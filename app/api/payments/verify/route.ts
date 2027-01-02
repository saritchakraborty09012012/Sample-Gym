import crypto from 'node:crypto';
import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import {
  fetchRazorpayPayment,
  getPaymentsMode,
  mockPaymentSignature,
  verifyRazorpayPaymentSignature,
  verifyRazorpaySubscriptionSignature,
  type RazorpayPayment,
} from '@/lib/payments';
import { capturePaymentAndActivate, recordSubscriptionCharge, stopReplacedMandate } from '@/lib/fulfillment';
import { attemptAutoRefund } from '@/lib/refunds';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 32 * 1024;

const verifySchema = z.object({
  razorpay_order_id: z.string().trim().min(4).max(120).optional().or(z.literal('')),
  razorpay_subscription_id: z.string().trim().min(4).max(120).optional().or(z.literal('')),
  razorpay_payment_id: z.string().trim().min(4).max(120),
  razorpay_signature: z.string().trim().min(16).max(256),
});

async function audit(action: string, entityId: string, details: Record<string, unknown>) {
  try {
    const sql = getSql();
    await sql`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
      values (${action}, 'payments', ${entityId}, 'public', ${sql.json(details as never)})`;
  } catch {
    /* best-effort audit */
  }
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`verify:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body too large' }, 413);
  }
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body too large' }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: 'Invalid payment response' }, 400);
  const d = parsed.data;
  const orderRef = d.razorpay_order_id || '';
  const subRef = d.razorpay_subscription_id || '';
  if ((orderRef && subRef) || (!orderRef && !subRef)) {
    return json({ ok: false, error: 'Invalid payment reference' }, 400);
  }
  const isSubscription = Boolean(subRef);
  const ref = isSubscription ? subRef : orderRef;

  const mode = getPaymentsMode();
  if (mode === 'disabled') {
    return json({ ok: false, error: 'Online payments are not enabled.' }, 503);
  }
  if (isSubscription && mode !== 'razorpay') {
    return json({ ok: false, error: 'Subscriptions are not available in this mode.' }, 400);
  }

  // 1) Cryptographic signature check (HMAC with the key secret) BEFORE touching any state.
  let valid = false;
  if (mode === 'mock') {
    const expected = mockPaymentSignature(orderRef, d.razorpay_payment_id, process.env.MOCK_PAYMENT_SECRET!);
    valid = expected === d.razorpay_signature;
  } else if (isSubscription) {
    valid = verifyRazorpaySubscriptionSignature(
      d.razorpay_payment_id,
      subRef,
      d.razorpay_signature,
      process.env.RAZORPAY_KEY_SECRET!,
    );
  } else {
    valid = verifyRazorpayPaymentSignature(
      orderRef,
      d.razorpay_payment_id,
      d.razorpay_signature,
      process.env.RAZORPAY_KEY_SECRET!,
    );
  }
  if (!valid) {
    // Do not write an audit row for every invalid signature: an unauthenticated caller could flood audit_logs.
    // The rate limiter above bounds attempts; keep a lightweight server log instead.
    console.warn('[api/payments/verify] invalid signature', { ref: ref.slice(0, 12), subscription: isSubscription });
    return json({ ok: false, code: 'invalid_signature', error: 'Payment signature could not be verified.' }, 400);
  }

  try {
    const sql = getSql();
    const rows = isSubscription
      ? await sql<{ id: string; gateway: string; amount_inr: number; status: string; membership_id: string | null }[]>`
          select id, gateway, amount_inr, status, membership_id from public.payments
          where razorpay_subscription_id = ${subRef} order by created_at asc limit 1
        `
      : await sql<{ id: string; gateway: string; amount_inr: number; status: string; membership_id: string | null }[]>`
          select id, gateway, amount_inr, status, membership_id from public.payments
          where razorpay_order_id = ${orderRef} limit 1
        `;
    const payment = rows[0];
    if (!payment) return json({ ok: false, error: 'Payment order not found.' }, 404);
    if (mode === 'mock' && payment.gateway !== 'mock') {
      return json({ ok: false, error: 'Payment gateway mismatch.' }, 400);
    }
    if (mode === 'razorpay' && payment.gateway !== 'razorpay') {
      return json({ ok: false, error: 'Payment gateway mismatch.' }, 400);
    }

    // 2) Defence in depth for Razorpay: ask Razorpay for the payment itself and confirm it belongs to this
    //    order/subscription, is captured (settled funds - an authorization alone never activates a membership)
    //    and matches the amount stored in our database. If Razorpay cannot be reached the verified signature
    //    is still proof of a genuine checkout response; the signed webhook remains the authoritative backstop.
    let gatewayPayment: RazorpayPayment | null = null;
    if (mode === 'razorpay') {
      try {
        gatewayPayment = await fetchRazorpayPayment(d.razorpay_payment_id);
      } catch (err) {
        console.warn('[api/payments/verify] gateway payment lookup failed:', err instanceof Error ? err.message : err);
      }
      if (!gatewayPayment) {
        // Fail closed: never activate on an unverified authorization when the gateway status is unknown.
        // The signed webhook (payment.captured / order.paid) settles the order once Razorpay captures it.
        return json(
          {
            ok: false,
            code: 'gateway_unavailable',
            error: 'We could not confirm the payment with the gateway yet. If money was deducted it will be confirmed automatically in a few minutes.',
          },
          503,
        );
      }
      const refOk = isSubscription
        ? gatewayPayment.subscription_id === subRef
        : gatewayPayment.order_id === orderRef;
      const amountOk = gatewayPayment.amount === payment.amount_inr * 100;
      if (!refOk || !amountOk) {
        await audit('payment.verify_rejected', payment.id, {
          reason: !refOk ? 'reference' : 'amount',
          gateway_status: gatewayPayment.status,
          expected_paise: payment.amount_inr * 100,
          got_paise: gatewayPayment.amount,
        });
        return json({ ok: false, code: 'payment_mismatch', error: 'This payment could not be matched to your order.' }, 400);
      }
      if (gatewayPayment.status !== 'captured') {
        await audit('payment.verify_rejected', payment.id, {
          reason: 'status',
          gateway_status: gatewayPayment.status,
        });
        return json(
          {
            ok: false,
            code: 'payment_pending',
            error: 'Your payment has not been captured yet. If money was deducted it will be confirmed automatically in a few minutes.',
          },
          409,
        );
      }
    }

    const method = mode === 'mock' ? 'mock' : gatewayPayment?.method || 'checkout';
    const captured = isSubscription
      ? await recordSubscriptionCharge({
          subscriptionId: subRef,
          paymentId: d.razorpay_payment_id,
          orderId: gatewayPayment?.order_id ?? null,
          amountPaise: gatewayPayment?.amount ?? payment.amount_inr * 100,
          method,
          signature: d.razorpay_signature,
          raw: { via: 'verify', mode },
          via: 'verify',
        })
      : await capturePaymentAndActivate({
          razorpayOrderId: orderRef,
          razorpayPaymentId: d.razorpay_payment_id,
          signature: d.razorpay_signature,
          method,
          raw: { via: 'verify', mode },
        });

    const paymentRowId = captured.paymentId ?? payment.id;
    if (captured.staleSubscriptionId) {
      // A one-time payment / new mandate replaced an older live mandate: stop the old one at cycle end.
      await stopReplacedMandate(captured.staleSubscriptionId, `verify:${mode}`, true);
    }
    if (captured.refundQueued && captured.refundSubscriptionId) {
      // The payment cannot activate a membership and is being refunded: stop that mandate immediately
      // so the customer is not charged again while the refund is in progress.
      await stopReplacedMandate(captured.refundSubscriptionId, `verify:${mode}:auto-refund`, false);
    }
    if (captured.refundQueued || (!captured.applied && captured.reason === 'already_recorded')) {
      try {
        // D-056: queue -> attempt -> (usually) complete the automatic refund before responding. If the
        // gateway call fails the row stays durable in refund_pending and the status page/cron retry it.
        await attemptAutoRefund(paymentRowId);
      } catch (err) {
        console.error('[api/payments/verify] auto refund attempt failed', err instanceof Error ? err.message : err);
      }
    }

    const meta = isSubscription
      ? await sql<{ amount_inr: number; status: string; membership_id: string | null; plan_slug: string | null; plan_name: string | null }[]>`
          select p.amount_inr, p.status, p.membership_id, mp.slug as plan_slug, mp.name as plan_name
          from public.payments p left join public.membership_plans mp on mp.id = p.plan_id
          where p.id = ${paymentRowId} limit 1
        `
      : await sql<{ amount_inr: number; status: string; membership_id: string | null; plan_slug: string | null; plan_name: string | null }[]>`
          select p.amount_inr, p.status, p.membership_id, mp.slug as plan_slug, mp.name as plan_name
          from public.payments p left join public.membership_plans mp on mp.id = p.plan_id
          where p.razorpay_order_id = ${orderRef} limit 1
        `;
    const info = meta[0];

    if (!captured.applied) {
      const reason = captured.reason || 'not_applied';
      const infoStatus = info?.status;
      // D-056: a captured payment that could not be applied is refunded automatically. Show the success
      // page only as a refund receipt (event_id null = no Purchase conversion event is fired); never as
      // an active membership.
      if ((infoStatus === 'refund_pending' || infoStatus === 'refunded') && (captured.refundQueued || reason === 'already_recorded')) {
        return json({
          ok: true,
          duplicate: reason === 'already_recorded',
          status: infoStatus,
          refund_pending: infoStatus === 'refund_pending',
          refunded: infoStatus === 'refunded',
          payment_id: paymentRowId,
          membership_id: captured.membershipId || info?.membership_id || undefined,
          event_id: null,
        });
      }
      // Only a payment that is already settled (or refunded) is a safe duplicate-success. Everything else
      // (amount mismatch, unknown/closed membership, duplicate payment id) must NOT show a success page.
      if ((infoStatus === 'captured' || infoStatus === 'refunded') && reason === 'already_recorded') {
        return json({
          ok: true,
          duplicate: true,
          status: infoStatus,
          payment_id: paymentRowId,
          membership_id: captured.membershipId || info?.membership_id || undefined,
          event_id: null,
        });
      }
      console.warn('[api/payments/verify] payment could not be applied', { reason, payment_id: paymentRowId });
      const closed = reason === 'membership_closed';
      return json(
        {
          ok: false,
          code: closed ? 'membership_closed' : 'payment_not_applied',
          reason,
          error: closed
            ? 'This membership is closed, so the payment could not be applied. Please contact the gym with your payment reference.'
            : 'We could not confirm this payment against your order yet. If money was deducted, please contact the gym with your payment reference.',
        },
        409,
      );
    }

    const eventId = crypto.randomUUID();
    const membershipId = captured.membershipId || info?.membership_id || undefined;
    const leadRows = membershipId
      ? await sql<{ member_email: string | null; member_phone: string; member_name: string }[]>`
          select member_email, member_phone, member_name from public.memberships where id = ${membershipId} limit 1
        `
      : [];
    const lead = leadRows[0];
    const capi = await sendMetaCapiEvent({
      eventName: 'Purchase',
      eventId,
      email: lead?.member_email || undefined,
      phone: lead?.member_phone,
      clientIp: ip,
      userAgent: req.headers.get('user-agent') || undefined,
      valueInr: info?.amount_inr,
      contentName: info?.plan_slug || undefined,
    });
    await audit('payment.verified', captured.paymentId || payment.id, {
      mode,
      subscription: isSubscription,
      event_id: eventId,
      capi: capi.sent,
      membership_id: membershipId || null,
    });

    return json({
      ok: true,
      duplicate: false,
      status: info?.status || 'captured',
      payment_id: captured.paymentId || payment.id,
      membership_id: membershipId,
      event_id: eventId,
      amount_inr: info?.amount_inr,
      plan_name: info?.plan_name || undefined,
      autopay: isSubscription,
      meta_capi: capi.sent,
    });
  } catch (err) {
    console.error('[api/payments/verify]', err);
    return json({ ok: false, error: 'Could not verify the payment right now. Please contact the gym.' }, 500);
  }
}
