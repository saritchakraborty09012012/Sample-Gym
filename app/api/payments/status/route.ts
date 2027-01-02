import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { attemptAutoRefund } from '@/lib/refunds';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`paystatus:${ip}`, 60, 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  const orderId = new URL(req.url).searchParams.get('order_id')?.trim() || '';
  if (!/^[A-Za-z0-9_\-]{4,120}$/.test(orderId)) {
    return json({ ok: false, error: 'Missing order reference' }, 400);
  }
  try {
    const sql = getSql();
    // D-045: the reference may be a Razorpay order id (one-time) or a subscription id (autopay).
    // A subscription can have several charge rows, so prefer the settled/captured one.
    // Public, unauthenticated endpoint: never return personal data (name, phone, email, expiry). The
    // order/subscription reference is only used to show the payment + plan confirmation on the status page.
    type StatusRow = {
      id: string;
      payment_status: string;
      amount_inr: number;
      purpose: string;
      is_subscription: boolean;
      membership_status: string | null;
      plan_name: string | null;
      duration_months: number | null;
      method: string | null;
      razorpay_payment_id: string | null;
      refund_reason: string | null;
      refund_needs_manual: boolean;
    };
    const loadStatus = () => sql<StatusRow[]>`
      select p.id, p.status as payment_status, p.amount_inr, p.purpose,
             (p.razorpay_subscription_id is not null) as is_subscription,
             m.status as membership_status, mp.name as plan_name,
             mp.duration_months, p.method, p.razorpay_payment_id,
             p.refund_reason, p.refund_needs_manual
      from public.payments p
      left join public.memberships m on m.id = p.membership_id
      left join public.membership_plans mp on mp.id = p.plan_id
      where p.razorpay_order_id = ${orderId} or p.razorpay_subscription_id = ${orderId}
      order by case when p.status = 'captured' then 0 when p.status = 'created' then 1 else 2 end, p.created_at desc
      limit 1
    `;
    let rows = await loadStatus();
    let r = rows[0];
    if (!r) return json({ ok: false, error: 'Order not found' }, 404);
    // D-056: opening the status page is one of the retry drivers for a stuck automatic refund. The
    // attempt is idempotent, leased and reconciles existing Razorpay refunds before creating any, so a
    // polling browser can never trigger a double refund. Only done for the referenced order's own row.
    if (r.payment_status === 'refund_pending' && r.refund_reason && !r.refund_needs_manual) {
      try {
        const attempt = await attemptAutoRefund(r.id);
        if (attempt.status !== 'skipped') {
          rows = await loadStatus();
          r = rows[0] ?? r;
        }
      } catch (err) {
        console.error('[api/payments/status] auto refund attempt failed', err instanceof Error ? err.message : err);
      }
    }
    const captured = r.payment_status === 'captured';
    // Method and payment reference are only exposed for verified captured payments. Reference is the gateway
    // payment id (or the order id as fallback) - never personal data. Used by the UPI receipt on /payment/success.
    const rawMethod = typeof r.method === 'string' ? r.method.trim().toLowerCase() : '';
    const paymentMethod = captured && /^[a-z0-9_ -]{2,24}$/.test(rawMethod) ? rawMethod : null;
    const paymentReference = captured ? r.razorpay_payment_id || orderId : null;
    return json({
      ok: true,
      order_id: orderId,
      payment_status: r.payment_status,
      amount_inr: r.amount_inr,
      purpose: r.purpose,
      autopay: r.is_subscription,
      membership_status: r.membership_status,
      plan_name: r.plan_name,
      duration_months: r.duration_months,
      payment_method: paymentMethod,
      payment_reference: paymentReference,
    });
  } catch (err) {
    console.error('[api/payments/status]', err);
    return json({ ok: false, error: 'Could not load payment status' }, 500);
  }
}
