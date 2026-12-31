import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { getPaymentsMode, verifyRazorpayWebhookSignature } from '@/lib/payments';
import {
  capturePaymentAndActivate,
  markPaymentFailed,
  markPaymentRefunded,
  markSubscriptionPaymentFailed,
  recordSubscriptionCharge,
  stopReplacedMandate,
  updateSubscriptionState,
} from '@/lib/fulfillment';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

const MAX_WEBHOOK_BYTES = 256 * 1024;

type WebhookEntity = {
  id?: string;
  order_id?: string | null;
  subscription_id?: string | null;
  plan_id?: string | null;
  method?: string | null;
  email?: string | null;
  contact?: string | null;
  amount?: number;
  status?: string;
  error_description?: string | null;
  payment_id?: string;
  current_end?: number | null;
};

type RazorpayWebhook = {
  event?: string;
  payload?: {
    payment?: { entity?: WebhookEntity };
    order?: { entity?: WebhookEntity };
    subscription?: { entity?: WebhookEntity };
    refund?: { entity?: WebhookEntity };
    invoice?: { entity?: WebhookEntity };
  };
};

const SUB_STATE: Record<string, { subscriptionStatus: string; autoRenew?: boolean; cancelled?: boolean }> = {
  'subscription.authenticated': { subscriptionStatus: 'authenticated', autoRenew: true },
  'subscription.activated': { subscriptionStatus: 'activated', autoRenew: true },
  'subscription.resumed': { subscriptionStatus: 'resumed', autoRenew: true },
  'subscription.paused': { subscriptionStatus: 'paused', autoRenew: false },
  'subscription.halted': { subscriptionStatus: 'halted', autoRenew: false },
  'subscription.cancelled': { subscriptionStatus: 'cancelled', autoRenew: false, cancelled: true },
  'subscription.completed': { subscriptionStatus: 'completed', autoRenew: false },
};

export async function POST(req: Request) {
  const mode = getPaymentsMode();
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (mode !== 'razorpay' || !secret) {
    return json({ ok: false, error: 'Payment webhook is not configured' }, 503);
  }

  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_WEBHOOK_BYTES) {
    return json({ ok: false, error: 'Webhook payload too large' }, 413);
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_WEBHOOK_BYTES) {
    return json({ ok: false, error: 'Webhook payload too large' }, 413);
  }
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
  const refundEntity = body.payload?.refund?.entity;
  const eventId =
    req.headers.get('x-razorpay-event-id') ||
    `${event}:${paymentEntity?.id || subscriptionEntity?.id || refundEntity?.id || 'unknown'}:${paymentEntity?.status || subscriptionEntity?.status || ''}`;

  const sql = getSql();
  try {
    // Idempotency ledger: the event is claimed with processed_at = null and only marked processed after
    // fulfillment + audit succeed. A delivery that is already processed is a duplicate; a claimed-but-
    // unprocessed row (previous attempt crashed/timed out) is re-processed safely because every handler
    // is idempotent per payment id.
    const claimed = await sql<{ id: string; processed: boolean }[]>`
      insert into public.webhook_events (provider, event_id, event_type, payload, processed_at)
      values ('razorpay', ${eventId}, ${event}, ${sql.json(body as never)}, null)
      on conflict (provider, event_id) do update set event_type = excluded.event_type
        where public.webhook_events.processed_at is null
      returning id, (processed_at is not null) as processed
    `;
    if (!claimed[0]) {
      return json({ ok: true, duplicate: true, event_id: eventId });
    }

    let detail: Record<string, unknown> = {};

    const firePurchase = async (membershipId: string | undefined, valueInr: number | undefined, planSlug?: string | null) => {
      if (!membershipId) return false;
      const mRows = await sql<{ member_email: string | null; member_phone: string; member_name: string }[]>`
        select member_email, member_phone, member_name from public.memberships where id = ${membershipId} limit 1
      `;
      const m = mRows[0];
      const capi = await sendMetaCapiEvent({
        eventName: 'Purchase',
        eventId: `wh_${eventId}`,
        email: m?.member_email || paymentEntity?.email || undefined,
        phone: m?.member_phone || paymentEntity?.contact || undefined,
        valueInr,
        contentName: planSlug || undefined,
      });
      return capi.sent;
    };

    switch (event) {
      case 'payment.captured':
      case 'order.paid': {
        const orderId = paymentEntity?.order_id || body.payload?.order?.entity?.id || null;
        const paymentId = paymentEntity?.id;
        let subId = paymentEntity?.subscription_id || null;
        if (!paymentId) {
          detail = { ignored: 'missing_payment_id' };
          break;
        }
        // Which kind of payment is this? A subscription charge carries subscription_id (and possibly an internal order id).
        const byOrder = orderId
          ? await sql<{ id: string; razorpay_subscription_id: string | null; amount_inr: number; plan_slug: string | null }[]>`
              select p.id, p.razorpay_subscription_id, p.amount_inr, mp.slug as plan_slug
              from public.payments p left join public.membership_plans mp on mp.id = p.plan_id
              where p.razorpay_order_id = ${orderId} limit 1
            `
          : [];
        const orderRow = byOrder[0];
        if (!subId && orderRow?.razorpay_subscription_id) subId = orderRow.razorpay_subscription_id;

        if (subId && !orderRow) {
          // Subscription charge (first charge or any renewal cycle): settle/extend idempotently.
          const rec = await recordSubscriptionCharge({
            subscriptionId: subId,
            paymentId,
            orderId,
            amountPaise: paymentEntity?.amount ?? null,
            method: paymentEntity?.method || null,
            signature: null,
            raw: body,
            via: 'webhook',
          });
          if (rec.staleSubscriptionId) await stopReplacedMandate(rec.staleSubscriptionId, 'webhook:payment.captured', true);
          detail = {
            subscription_id: subId,
            payment_id: paymentId,
            applied: rec.applied,
            reason: rec.reason,
            membership_id: rec.membershipId,
            expiry: rec.expiryDate,
          };
          if (rec.applied) {
            detail.capi = await firePurchase(rec.membershipId, paymentEntity?.amount ? Math.round(paymentEntity.amount / 100) : undefined);
          }
        } else if (orderId && !orderRow) {
          detail = { order_id: orderId, payment_id: paymentId, ignored: 'unknown_order' };
        } else if (orderId && orderRow) {
          // Never settle an order for a different amount than the price stored on our payment row.
          if (paymentEntity?.amount != null && paymentEntity.amount !== orderRow.amount_inr * 100) {
            await sql`insert into public.audit_logs (actor_email, action, entity, entity_id, details)
              values ('razorpay', 'payment.amount_mismatch', 'payments', ${orderRow.id}, ${
                sql.json({ order_id: orderId, payment_id: paymentId, event, expected_paise: orderRow.amount_inr * 100, got_paise: paymentEntity.amount } as never)
              })`;
            detail = { order_id: orderId, payment_id: paymentId, applied: false, reason: 'amount_mismatch' };
            break;
          }
          const captured = await capturePaymentAndActivate({
            razorpayOrderId: orderId,
            razorpayPaymentId: paymentId,
            signature: null,
            method: paymentEntity?.method || null,
            raw: body,
          });
          if (captured.staleSubscriptionId) await stopReplacedMandate(captured.staleSubscriptionId, 'webhook:order.paid', true);
          detail = {
            order_id: orderId,
            payment_id: paymentId,
            applied: captured.applied,
            reason: captured.reason,
            membership_id: captured.membershipId,
          };
          if (captured.applied) {
            detail.capi = await firePurchase(captured.membershipId, orderRow.amount_inr, orderRow.plan_slug);
          }
        } else {
          detail = { payment_id: paymentId, ignored: 'missing_order_or_subscription_id' };
        }
        break;
      }
      case 'payment.failed': {
        const orderId = paymentEntity?.order_id || null;
        const subId = paymentEntity?.subscription_id || null;
        const reason = paymentEntity?.error_description || 'Payment failed';
        const failedId = paymentEntity?.id || null;
        if (subId) {
          await markSubscriptionPaymentFailed(subId, failedId, reason);
          detail = { subscription_id: subId, payment_id: failedId, failed: true };
        } else if (orderId) {
          await markPaymentFailed(orderId, reason, failedId);
          detail = { order_id: orderId, payment_id: failedId, failed: true };
        } else {
          detail = { ignored: 'missing_order_or_subscription_id' };
        }
        break;
      }
      case 'subscription.charged': {
        const subId = subscriptionEntity?.id;
        if (!subId) {
          detail = { ignored: 'missing_subscription_id' };
          break;
        }
        if (paymentEntity?.id) {
          const rec = await recordSubscriptionCharge({
            subscriptionId: subId,
            paymentId: paymentEntity.id,
            orderId: paymentEntity.order_id || null,
            amountPaise: paymentEntity.amount ?? null,
            method: paymentEntity.method || null,
            signature: null,
            raw: body,
            via: 'webhook',
          });
          if (rec.staleSubscriptionId) await stopReplacedMandate(rec.staleSubscriptionId, 'webhook:subscription.charged', true);
          detail = {
            subscription_id: subId,
            payment_id: paymentEntity.id,
            applied: rec.applied,
            reason: rec.reason,
            membership_id: rec.membershipId,
            expiry: rec.expiryDate,
          };
          if (rec.applied) {
            // Monotonic: never re-enables a mandate that was cancelled / set to cancel at cycle end.
            await updateSubscriptionState(subId, { subscriptionStatus: 'active', autoRenew: true });
            detail.capi = await firePurchase(rec.membershipId, paymentEntity.amount ? Math.round(paymentEntity.amount / 100) : undefined);
          }
        } else {
          // No payment entity in the payload: never extend a membership without a settled payment id.
          detail = { subscription_id: subId, ignored: 'missing_payment_id' };
        }
        break;
      }
      case 'refund.created':
      case 'refund.processed':
      case 'refund.failed': {
        const pid = refundEntity?.payment_id;
        if (!pid) {
          detail = { ignored: 'missing_payment_id' };
          break;
        }
        if (event === 'refund.processed') {
          // `amount` on the refund entity is the refunded amount in paise; missing => treated as a full refund.
          const res = await markPaymentRefunded(pid, refundEntity?.id || null, refundEntity?.amount ?? null);
          if (res.full && res.subscriptionId) {
            // Full refund: stop the autopay mandate immediately so the refunded member is not charged again.
            await stopReplacedMandate(res.subscriptionId, 'webhook:refund.processed', false);
          }
          detail = {
            payment_id: pid,
            refund_id: refundEntity?.id || null,
            applied: res.found,
            full_refund: res.full,
            membership_id: res.membershipId,
            subscription_id: res.subscriptionId,
          };
        } else if (event === 'refund.created') {
          await sql`
            update public.payments set status = case when status in ('captured', 'refund_pending') then 'refund_pending' else status end,
              refund_id = coalesce(${refundEntity?.id || null}, refund_id), updated_at = now()
            where razorpay_payment_id = ${pid}
          `;
          detail = { payment_id: pid, refund_id: refundEntity?.id || null, refund_pending: true };
        } else {
          await sql`
            update public.payments set status = case when status = 'refund_pending' then 'captured' else status end, updated_at = now()
            where razorpay_payment_id = ${pid}
          `;
          detail = { payment_id: pid, refund_id: refundEntity?.id || null, refund_failed: true };
        }
        break;
      }
      default: {
        const state = SUB_STATE[event];
        const subId = subscriptionEntity?.id;
        if (state && subId) {
          await updateSubscriptionState(subId, { ...state, planId: subscriptionEntity?.plan_id || null });
          detail = { subscription_id: subId, subscription_status: state.subscriptionStatus, auto_renew: state.autoRenew ?? null };
        } else {
          detail = { unhandled_event: event };
        }
      }
    }

    await sql`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
      values (${`webhook.${event}`}, 'webhook_events', ${eventId}, 'razorpay', ${sql.json(detail as never)})`;
    await sql`update public.webhook_events set processed_at = now()
      where provider = 'razorpay' and event_id = ${eventId}`;
    return json({ ok: true, event, event_id: eventId, detail });
  } catch (err) {
    // Processing failed after the event was claimed: release the claim (only if it was never completed)
    // so Razorpay's retry can re-process it. Already-processed events are never deleted.
    console.error('[api/payments/webhook]', err);
    try {
      await sql`delete from public.webhook_events where provider = 'razorpay' and event_id = ${eventId} and processed_at is null`;
    } catch {
      /* ignore */
    }
    return json({ ok: false, error: 'Webhook processing failed' }, 500);
  }
}
