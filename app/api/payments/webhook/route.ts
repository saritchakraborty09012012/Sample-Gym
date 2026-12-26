import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { getPaymentsMode, verifyRazorpayWebhookSignature } from '@/lib/payments';
import { addMonths, capturePaymentAndActivate, isoDate, markPaymentFailed } from '@/lib/fulfillment';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

type RazorpayWebhook = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; method?: string; email?: string; contact?: string; amount?: number; error_description?: string; status?: string } };
    order?: { entity?: { id?: string; amount?: number; receipt?: string } };
    subscription?: { entity?: { id?: string; status?: string; current_end?: number } };
    invoice?: { entity?: { id?: string; subscription_id?: string } };
  };
};

export async function POST(req: Request) {
  const mode = getPaymentsMode();
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (mode !== 'razorpay' || !secret) {
    return json({ ok: false, error: 'Payment webhook is not configured' }, 503);
  }

  const raw = await req.text();
  const signature = req.headers.get('x-razorpay-signature') || '';
  if (!signature || !verifyRazorpayWebhookSignature(raw, signature, secret)) {
    return json({ ok: false, error: 'Invalid webhook signature' }, 400);
  }

  let body: RazorpayWebhook;
  try {
    body = JSON.parse(raw) as RazorpayWebhook;
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const event = body.event || 'unknown';
  const paymentEntity = body.payload?.payment?.entity;
  const subscriptionEntity = body.payload?.subscription?.entity;
  const eventId =
    req.headers.get('x-razorpay-event-id') ||
    `${event}:${paymentEntity?.id || paymentEntity?.order_id || subscriptionEntity?.id || 'unknown'}`;

  const sql = getSql();
  try {
    // Idempotency ledger: only the first delivery of an event id is processed.
    const inserted = await sql<{ id: string }[]>`
      insert into public.webhook_events (provider, event_id, event_type, payload)
      values ('razorpay', ${eventId}, ${event}, ${sql.json(body as never)})
      on conflict (provider, event_id) do nothing
      returning id
    `;
    if (!inserted[0]) {
      return json({ ok: true, duplicate: true, event_id: eventId });
    }

    let detail: Record<string, unknown> = {};

    switch (event) {
      case 'payment.captured':
      case 'order.paid': {
        const orderId = paymentEntity?.order_id || body.payload?.order?.entity?.id;
        const paymentId = paymentEntity?.id;
        if (!orderId || !paymentId) {
          detail = { ignored: 'missing_order_or_payment_id' };
          break;
        }
        const before = await sql<{ status: string; membership_id: string | null; amount_inr: number; plan_slug: string | null }[]>`
          select p.status, p.membership_id, p.amount_inr, mp.slug as plan_slug
          from public.payments p left join public.membership_plans mp on mp.id = p.plan_id
          where p.razorpay_order_id = ${orderId} limit 1
        `;
        const captured = await capturePaymentAndActivate({
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          signature,
          method: paymentEntity?.method || null,
          raw: body,
        });
        detail = { order_id: orderId, payment_id: paymentId, applied: captured.applied };
        if (captured.applied && captured.membershipId) {
          const mRows = await sql<{ member_email: string | null; member_phone: string; member_name: string }[]>`
            select member_email, member_phone, member_name from public.memberships where id = ${captured.membershipId} limit 1
          `;
          const m = mRows[0];
          const capi = await sendMetaCapiEvent({
            eventName: 'Purchase',
            eventId: `wh_${eventId}`,
            email: m?.member_email || paymentEntity?.email || undefined,
            phone: m?.member_phone || paymentEntity?.contact || undefined,
            valueInr: before[0]?.amount_inr,
            contentName: before[0]?.plan_slug || undefined,
          });
          detail.capi = capi.sent;
        }
        break;
      }
      case 'payment.failed': {
        const orderId = paymentEntity?.order_id;
        if (orderId) {
          await markPaymentFailed(orderId, paymentEntity?.error_description || 'Payment failed', paymentEntity?.id || null);
          detail = { order_id: orderId, failed: true };
        }
        break;
      }
      case 'subscription.charged': {
        const subId = subscriptionEntity?.id;
        if (subId) {
          const rows = await sql<
            { id: string; plan_id: string | null; status: string; expiry_date: string | null }[]
          >`select id, plan_id, status, expiry_date::text from public.memberships where razorpay_subscription_id = ${subId} limit 1`;
          const m = rows[0];
          if (m) {
            const monthsRows = m.plan_id
              ? await sql<{ duration_months: number | null }[]>`select duration_months from public.membership_plans where id = ${m.plan_id}`
              : [];
            const months = monthsRows[0]?.duration_months ?? 1;
            const now = new Date();
            const base = m.expiry_date && new Date(`${m.expiry_date}T00:00:00Z`) > now ? new Date(`${m.expiry_date}T00:00:00Z`) : now;
            const expiry = addMonths(base, months);
            await sql`update public.memberships set status = 'active', start_date = coalesce(start_date, ${isoDate(now)}),
                      expiry_date = ${isoDate(expiry)}, auto_renew = true, updated_at = now() where id = ${m.id}`;
            const amountPaise = paymentEntity?.amount ?? body.payload?.order?.entity?.amount ?? 0;
            const amountInr = Math.max(1, Math.round(amountPaise / 100)) || 1;
            await sql`insert into public.payments (membership_id, plan_id, amount_inr, currency, status, gateway,
                        razorpay_order_id, razorpay_payment_id, razorpay_subscription_id, method, verified_at, raw_meta)
                      values (${m.id}, ${m.plan_id}, ${amountInr}, 'INR', 'captured', 'razorpay',
                        ${paymentEntity?.order_id || null}, ${paymentEntity?.id || null}, ${subId},
                        ${paymentEntity?.method || null}, now(), ${sql.json(body as never)})
                      on conflict (razorpay_order_id) do nothing`;
            detail = { subscription_id: subId, membership_id: m.id, renewed_until: isoDate(expiry) };
          } else {
            detail = { subscription_id: subId, ignored: 'no_matching_membership' };
          }
        }
        break;
      }
      case 'subscription.cancelled':
      case 'subscription.halted': {
        const subId = subscriptionEntity?.id;
        if (subId) {
          await sql`update public.memberships set auto_renew = false, cancelled_at = coalesce(cancelled_at, now()), updated_at = now()
                    where razorpay_subscription_id = ${subId}`;
          detail = { subscription_id: subId, auto_renew: false };
        }
        break;
      }
      default:
        detail = { unhandled_event: event };
    }

    await sql`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
      values (${`webhook.${event}`}, 'webhook_events', ${eventId}, 'razorpay', ${sql.json(detail as never)})`;
    return json({ ok: true, event: event, event_id: eventId, detail });
  } catch (err) {
    // Processing failed after the event was recorded: remove the ledger row so Razorpay's retry can re-process it.
    console.error('[api/payments/webhook]', err);
    try {
      await sql`delete from public.webhook_events where provider = 'razorpay' and event_id = ${eventId}`;
    } catch {
      /* ignore */
    }
    return json({ ok: false, error: 'Webhook processing failed' }, 500);
  }
}
