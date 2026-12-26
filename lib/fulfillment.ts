import { getSql } from './db';
import crypto from 'node:crypto';

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const targetMonth = d.getUTCMonth() + months;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(targetMonth);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/**
 * Idempotently move a captured payment to 'captured' and activate its membership.
 * Called from the verified webhook (Razorpay) and immediately after mock checkout verification.
 * Returns { applied: boolean } where applied=false means it was already processed.
 */
export async function capturePaymentAndActivate(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature?: string | null;
  method?: string | null;
  raw?: unknown;
}): Promise<{ applied: boolean; membershipId?: string; paymentId?: string }> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const payments = await tx<{
      id: string;
      membership_id: string | null;
      plan_id: string | null;
      amount_inr: number;
      status: string;
      razorpay_payment_id: string | null;
    }[]>`
      select id, membership_id, plan_id, amount_inr, status, razorpay_payment_id from public.payments
      where razorpay_order_id = ${input.razorpayOrderId} for update
    `;
    const payment = payments[0];
    if (!payment) return { applied: false };
    if (payment.status === 'captured' || payment.status === 'refunded') {
      return { applied: false, paymentId: payment.id, membershipId: payment.membership_id ?? undefined };
    }
    await tx`
      update public.payments set
        status = 'captured',
        razorpay_payment_id = ${input.razorpayPaymentId},
        razorpay_signature = ${input.signature ?? null},
        method = ${input.method ?? null},
        verified_at = now(),
        raw_meta = ${input.raw ? tx.json(input.raw as never) : null},
        updated_at = now()
      where id = ${payment.id}
    `;
    let membershipId = payment.membership_id ?? undefined;
    if (membershipId) {
      const mRows = await tx<{ id: string; plan_id: string | null; status: string; start_date: string | null }[]>`
        select id, plan_id, status, start_date from public.memberships where id = ${membershipId} for update
      `;
      const membership = mRows[0];
      if (membership && (membership.status === 'pending_payment' || membership.status === 'pending_activation')) {
        const planId = membership.plan_id || payment.plan_id;
        const plans = planId
          ? await tx<{ duration_months: number | null; auto_renew: boolean }[]>`
              select duration_months, auto_renew from public.membership_plans where id = ${planId}
            `
          : [];
        const months = plans[0]?.duration_months ?? 1;
        const start = new Date();
        const expiry = addMonths(start, months);
        await tx`
          update public.memberships set
            status = 'active',
            start_date = ${isoDate(start)},
            expiry_date = ${isoDate(expiry)},
            price_paid_inr = ${payment.amount_inr},
            auto_renew = ${plans[0]?.auto_renew ?? false},
            updated_at = now()
          where id = ${membershipId}
        `;
        if (membershipId) {
          await tx`
            update public.leads set status = 'active', updated_at = now()
            where id = (select lead_id from public.memberships where id = ${membershipId})
          `;
        }
      }
    }
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:webhook', 'payment.captured', 'payments', ${payment.id}, ${tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId } as never)})
    `;
    return { applied: true, paymentId: payment.id, membershipId };
  });
}

export async function markPaymentFailed(razorpayOrderId: string, reason: string, paymentId?: string | null) {
  const sql = getSql();
  await sql`
    update public.payments set
      status = case when status = 'captured' then status else 'failed' end,
      razorpay_payment_id = coalesce(${paymentId ?? null}, razorpay_payment_id),
      failure_reason = ${reason},
      updated_at = now()
    where razorpay_order_id = ${razorpayOrderId} and status not in ('captured', 'refunded')
  `;
  await sql`
    update public.memberships set status = 'pending_payment', updated_at = now()
    where id = (select membership_id from public.payments where razorpay_order_id = ${razorpayOrderId})
      and status = 'pending_payment'
  `;
}

export function newMockId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}
