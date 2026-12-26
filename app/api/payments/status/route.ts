import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';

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
    const rows = await sql<
      {
        payment_status: string;
        amount_inr: number;
        membership_status: string | null;
        plan_name: string | null;
        duration_months: number | null;
        expiry_date: string | null;
        member_name: string | null;
      }[]
    >`
      select p.status as payment_status, p.amount_inr, m.status as membership_status, mp.name as plan_name,
             mp.duration_months, m.expiry_date::text, m.member_name
      from public.payments p
      left join public.memberships m on m.id = p.membership_id
      left join public.membership_plans mp on mp.id = p.plan_id
      where p.razorpay_order_id = ${orderId} limit 1
    `;
    const r = rows[0];
    if (!r) return json({ ok: false, error: 'Order not found' }, 404);
    return json({
      ok: true,
      order_id: orderId,
      payment_status: r.payment_status,
      amount_inr: r.amount_inr,
      membership_status: r.membership_status,
      plan_name: r.plan_name,
      duration_months: r.duration_months,
      expiry_date: r.expiry_date,
      member_name: r.member_name ? r.member_name.split(' ')[0] : null,
    });
  } catch (err) {
    console.error('[api/payments/status]', err);
    return json({ ok: false, error: 'Could not load payment status' }, 500);
  }
}
