import crypto from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { getSql } from './db';
import { cancelRazorpaySubscription, getPaymentsMode, isSubscriptionAlreadyStoppedError } from './payments';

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

const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * D-045: every membership date is an India Standard Time calendar date (the gym is in Bokaro, IST).
 * Using UTC here would give a 00:00-05:30 IST purchase the previous day as start/expiry (one day short).
 */
export function istDate(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Add whole months to a YYYY-MM-DD calendar date, clamping to the last day of the target month. */
export function addMonthsToDate(dateIso: string, months: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return dateIso;
  const target = m - 1 + months;
  const year = y + Math.floor(target / 12);
  const month = ((target % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

export type PaymentPurpose = 'new' | 'renewal' | 'switch' | 'subscription';

type MembershipRow = {
  id: string;
  user_id: string | null;
  plan_id: string | null;
  status: string;
  start_date: string | null;
  expiry_date: string | null;
  razorpay_subscription_id: string | null;
  subscription_status: string | null;
};

/** Terminal membership states: a captured charge must never re-activate these (the gym closed/refunded the member). */
const CLOSED_MEMBERSHIP_STATES = new Set(['cancelled', 'refunded']);
const STOPPED_MANDATE_STATES = new Set(['cancel_at_cycle_end', 'cancelled', 'completed', 'halted']);

/**
 * D-045 - single rule for what a captured payment does to a membership:
 *  - pending membership (first purchase): starts today (IST), expires today + plan duration.
 *  - active/expiring/expired membership on the SAME plan (renewal or an autopay cycle): the new term
 *    is stacked on top of the remaining days (from max(today, expiry)).
 *  - active/expiring membership on a DIFFERENT plan (switch): the new plan starts today.
 * The new expiry is always computed from the plan row in the database, never from the client.
 */
export function computeMembershipTerm(input: {
  membershipStatus: string;
  membershipPlanId: string | null;
  membershipExpiry: string | null;
  paymentPlanId: string;
  durationMonths: number;
  now: Date;
}): { action: 'start' | 'extend'; startDate: string; expiryDate: string } {
  const todayIso = istDate(input.now);
  const pending = input.membershipStatus === 'pending_payment' || input.membershipStatus === 'pending_activation';
  const samePlan = Boolean(input.membershipPlanId && input.membershipPlanId === input.paymentPlanId);
  const months = Math.max(1, Math.round(input.durationMonths || 1));
  if (!pending && samePlan && input.membershipExpiry) {
    const base = input.membershipExpiry > todayIso ? input.membershipExpiry : todayIso;
    return { action: 'extend', startDate: todayIso, expiryDate: addMonthsToDate(base, months) };
  }
  return { action: 'start', startDate: todayIso, expiryDate: addMonthsToDate(todayIso, months) };
}

async function applyPaymentToMembership(
  tx: TransactionSql,
  membership: MembershipRow,
  payment: {
    planId: string | null;
    amountInr: number;
    purpose: PaymentPurpose;
    subscription: boolean;
    subscriptionId?: string | null;
  },
  now: Date,
): Promise<{ staleSubscriptionId: string | null }> {
  const planId = payment.planId || membership.plan_id;
  if (!planId) return { staleSubscriptionId: null };
  const plans = await tx<{ duration_months: number | null; auto_renew: boolean }[]>`
    select duration_months, auto_renew from public.membership_plans where id = ${planId} limit 1
  `;
  const months = plans[0]?.duration_months ?? 1;
  const pending = membership.status === 'pending_payment' || membership.status === 'pending_activation';
  const term = computeMembershipTerm({
    membershipStatus: membership.status,
    membershipPlanId: membership.plan_id,
    membershipExpiry: membership.expiry_date,
    paymentPlanId: planId,
    durationMonths: months,
    now,
  });

  const existingSub = membership.razorpay_subscription_id || null;
  const existingStatus = (membership.subscription_status || '').toLowerCase();
  // Only a mandate that is still charging without a pending stop needs to be stopped after a replacement.
  const existingLive = Boolean(existingSub) && !STOPPED_MANDATE_STATES.has(existingStatus);

  let staleSubscriptionId: string | null = null;
  let nextSubId: string | null = existingSub;
  let nextSubStatus: string | null = membership.subscription_status;
  let autoRenew: boolean;

  if (payment.subscription) {
    const newSubId = payment.subscriptionId ?? existingSub;
    if (existingSub && newSubId && existingSub !== newSubId && existingLive) {
      // The member replaced an older live mandate: stop the old one at cycle end now that the new one has settled.
      staleSubscriptionId = existingSub;
    }
    const sameMandateStopped = Boolean(newSubId && existingSub === newSubId && STOPPED_MANDATE_STATES.has(existingStatus));
    nextSubId = newSubId;
    if (sameMandateStopped) {
      // A final charge on a mandate that was cancelled / set to cancel at cycle end still pays for its term,
      // but it must not switch auto-renew back on.
      nextSubStatus = membership.subscription_status;
      autoRenew = false;
    } else {
      nextSubStatus = 'active';
      autoRenew = true;
    }
  } else {
    autoRenew = (plans[0]?.auto_renew ?? false) && !(existingSub && STOPPED_MANDATE_STATES.has(existingStatus));
    if (existingSub && existingLive) {
      // One-time renewal / switch: keep the old mandate id for webhook reconciliation, stop it at cycle end.
      staleSubscriptionId = existingSub;
      nextSubStatus = 'cancel_at_cycle_end';
    }
  }

  await tx`
    update public.memberships set
      status = 'active',
      plan_id = ${planId},
      start_date = ${term.startDate},
      expiry_date = ${term.expiryDate},
      price_paid_inr = ${payment.amountInr},
      auto_renew = ${autoRenew},
      razorpay_subscription_id = ${nextSubId},
      subscription_status = ${nextSubStatus},
      updated_at = now()
    where id = ${membership.id}
  `;
  if (pending) {
    await tx`
      update public.leads set status = 'active', updated_at = now()
      where id = (select lead_id from public.memberships where id = ${membership.id})
    `;
  }
  return { staleSubscriptionId };
}

/**
 * Best-effort stop of a replaced / refunded autopay mandate. Never throws: a failure is written to
 * audit_logs as `autopay.old_mandate_stop_failed` so the gym can cancel it in the Razorpay dashboard.
 * The replaced mandate is also no longer attached to any membership, so a stray charge on it is never credited.
 */
export async function stopReplacedMandate(subscriptionId: string, context: string, atCycleEnd = true) {
  if (!subscriptionId) return;
  let stopped = false;
  let errorMessage: string | null = null;
  if (getPaymentsMode() === 'razorpay') {
    try {
      await cancelRazorpaySubscription(subscriptionId, atCycleEnd);
      stopped = true;
    } catch (err) {
      if (isSubscriptionAlreadyStoppedError(err)) stopped = true;
      else errorMessage = err instanceof Error ? err.message : 'unknown error';
    }
  } else {
    stopped = true;
  }
  try {
    const sql = getSql();
    await sql`insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:payments', ${stopped ? 'autopay.old_mandate_stopped' : 'autopay.old_mandate_stop_failed'}, 'memberships', ${subscriptionId}, ${
        sql.json({ context, at_cycle_end: atCycleEnd, error: errorMessage } as never)
      })`;
  } catch {
    /* best-effort audit */
  }
  if (!stopped) console.error('[fulfillment] could not stop old mandate', subscriptionId, errorMessage);
}

/**
 * Idempotently move an order payment to 'captured' and apply it to its membership
 * (new / renewal / switch). Called after checkout signature verification and from the
 * Razorpay webhook. applied=false means it was already processed (safe to call twice).
 */
export async function capturePaymentAndActivate(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature?: string | null;
  method?: string | null;
  raw?: unknown;
}): Promise<{
  applied: boolean;
  reason?: string;
  membershipId?: string;
  paymentId?: string;
  purpose?: PaymentPurpose;
  staleSubscriptionId?: string | null;
}> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const payments = await tx<
      {
        id: string;
        membership_id: string | null;
        plan_id: string | null;
        amount_inr: number;
        status: string;
        purpose: PaymentPurpose;
        razorpay_payment_id: string | null;
      }[]
    >`
      select id, membership_id, plan_id, amount_inr, status, purpose, razorpay_payment_id from public.payments
      where razorpay_order_id = ${input.razorpayOrderId} for update
    `;
    const payment = payments[0];
    if (!payment) return { applied: false, reason: 'unknown_order' };
    if (payment.status === 'captured' || payment.status === 'refunded') {
      return { applied: false, reason: 'already_recorded', paymentId: payment.id, membershipId: payment.membership_id ?? undefined };
    }
    // Never let one gateway payment id settle two payment rows.
    const dup = await tx<{ id: string }[]>`
      select id from public.payments where razorpay_payment_id = ${input.razorpayPaymentId} and id <> ${payment.id} limit 1
    `;
    if (dup[0]) {
      return { applied: false, reason: 'duplicate_payment', paymentId: payment.id, membershipId: payment.membership_id ?? undefined };
    }
    await tx`
      update public.payments set
        status = 'captured',
        razorpay_payment_id = ${input.razorpayPaymentId},
        razorpay_signature = ${input.signature ?? null},
        method = coalesce(${input.method ?? null}, method),
        failure_reason = null,
        verified_at = now(),
        raw_meta = ${input.raw ? tx.json(input.raw as never) : null},
        updated_at = now()
      where id = ${payment.id}
    `;
    const membershipId = payment.membership_id ?? undefined;
    let staleSubscriptionId: string | null = null;
    if (membershipId) {
      const mRows = await tx<MembershipRow[]>`
        select id, user_id, plan_id, status, start_date::text, expiry_date::text, razorpay_subscription_id, subscription_status
        from public.memberships where id = ${membershipId} for update
      `;
      const membership = mRows[0];
      if (membership && CLOSED_MEMBERSHIP_STATES.has((membership.status || '').toLowerCase())) {
        // Money was captured for a membership the gym already closed/refunded: record the payment for
        // reconciliation, but never re-activate it. Flag it loudly for a manual refund.
        await tx`
          insert into public.audit_logs (actor_email, action, entity, entity_id, details)
          values ('system:payments', 'payment.captured_closed_membership', 'payments', ${payment.id}, ${
            tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, membership_id: membershipId, membership_status: membership.status } as never)
          })
        `;
        return { applied: false, reason: 'membership_closed', paymentId: payment.id, membershipId };
      }
      if (membership) {
        const res = await applyPaymentToMembership(
          tx,
          membership,
          {
            planId: payment.plan_id,
            amountInr: payment.amount_inr,
            purpose: payment.purpose,
            subscription: false,
            subscriptionId: null,
          },
          new Date(),
        );
        staleSubscriptionId = res.staleSubscriptionId;
      }
    }
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:payments', 'payment.captured', 'payments', ${payment.id}, ${
        tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, purpose: payment.purpose } as never)
      })
    `;
    return { applied: true, paymentId: payment.id, membershipId, purpose: payment.purpose, staleSubscriptionId };
  });
}

/**
 * Idempotently record an autopay (subscription) charge and extend/activate its membership.
 * The first charge settles the pending 'created' row from checkout; later cycles insert a new
 * captured row. A razorpay_payment_id is only ever recorded once.
 */
export async function recordSubscriptionCharge(input: {
  subscriptionId: string;
  paymentId: string;
  orderId?: string | null;
  amountPaise?: number | null;
  method?: string | null;
  signature?: string | null;
  raw?: unknown;
  via: string;
}): Promise<{
  applied: boolean;
  paymentId?: string;
  membershipId?: string;
  expiryDate?: string | null;
  reason?: string;
  staleSubscriptionId?: string | null;
}> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const done = await tx<{ id: string; membership_id: string | null }[]>`
      select id, membership_id from public.payments where razorpay_payment_id = ${input.paymentId} limit 1
    `;
    if (done[0]) return { applied: false, reason: 'already_recorded', paymentId: done[0].id, membershipId: done[0].membership_id ?? undefined };

    // The first charge settles the pending 'created' payment row made at checkout (which links the membership).
    // Later cycles find the membership through the subscription id attached on that first settled charge.
    const pendingRows = await tx<
      { id: string; membership_id: string | null; plan_id: string | null; amount_inr: number; purpose: PaymentPurpose }[]
    >`
      select id, membership_id, plan_id, amount_inr, purpose from public.payments
      where razorpay_subscription_id = ${input.subscriptionId} and razorpay_payment_id is null
        and status in ('created', 'failed')
      order by created_at asc limit 1 for update
    `;
    const pending = pendingRows[0];
    let membershipId = pending?.membership_id ?? null;
    if (!membershipId) {
      const bySub = await tx<{ id: string }[]>`
        select id from public.memberships where razorpay_subscription_id = ${input.subscriptionId} limit 1
      `;
      membershipId = bySub[0]?.id ?? null;
    }
    if (!membershipId) return { applied: false, reason: 'unknown_subscription' };

    const mRows = await tx<MembershipRow[]>`
      select id, user_id, plan_id, status, start_date::text, expiry_date::text, razorpay_subscription_id, subscription_status
      from public.memberships where id = ${membershipId} for update
    `;
    const membership = mRows[0];
    if (!membership) return { applied: false, reason: 'unknown_subscription' };
    // Re-check now that the membership row is locked: a concurrent delivery (webhook + verify) may have just recorded it.
    const doneAfterLock = await tx<{ id: string }[]>`
      select id from public.payments where razorpay_payment_id = ${input.paymentId} limit 1
    `;
    if (doneAfterLock[0]) return { applied: false, reason: 'already_recorded', paymentId: doneAfterLock[0].id, membershipId: membership.id };

    const planId = pending?.plan_id || membership.plan_id;
    const plans = planId
      ? await tx<{ price_inr: number | null }[]>`select price_inr from public.membership_plans where id = ${planId} limit 1`
      : [];
    const expectedAmountInr = (pending?.amount_inr && pending.amount_inr > 0 ? pending.amount_inr : 0) || plans[0]?.price_inr || 0;
    // A settled charge must match the price stored in our database; never credit a short/partial payment.
    if (input.amountPaise && expectedAmountInr > 0 && input.amountPaise !== expectedAmountInr * 100) {
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.subscription_amount_mismatch', 'payments', ${pending?.id ?? membership.id}, ${
          tx.json({
            subscription_id: input.subscriptionId,
            payment_id: input.paymentId,
            via: input.via,
            expected_paise: expectedAmountInr * 100,
            got_paise: input.amountPaise,
          } as never)
        })
      `;
      return { applied: false, membershipId: membership.id, reason: 'amount_mismatch' };
    }
    const gatewayAmountInr = input.amountPaise && input.amountPaise > 0 ? Math.round(input.amountPaise / 100) : 0;
    const amountInr = expectedAmountInr || gatewayAmountInr;
    if (amountInr <= 0) return { applied: false, membershipId: membership.id, reason: 'missing_amount' };

    // A Razorpay order id can only be stored once (unique). If one is already recorded, keep it as-is
    // (it belongs to another payment row) - the subscription id and payment id are what identify this charge.
    let orderId = input.orderId || null;
    if (orderId) {
      const taken = await tx<{ id: string }[]>`select id from public.payments where razorpay_order_id = ${orderId} limit 1`;
      if (taken[0]) orderId = null;
    }

    let paymentId: string;
    let paymentPlanId = planId;
    if (pending) {
      paymentPlanId = pending.plan_id || planId;
      await tx`
        update public.payments set
          status = 'captured',
          razorpay_payment_id = ${input.paymentId},
          razorpay_order_id = coalesce(razorpay_order_id, ${orderId}),
          razorpay_signature = coalesce(${input.signature ?? null}, razorpay_signature),
          method = ${input.method ?? null},
          failure_reason = null,
          verified_at = now(),
          raw_meta = ${input.raw ? tx.json(input.raw as never) : null},
          updated_at = now()
        where id = ${pending.id}
      `;
      paymentId = pending.id;
    } else {
      const inserted = await tx<{ id: string }[]>`
        insert into public.payments (membership_id, user_id, plan_id, amount_inr, currency, status, gateway,
          razorpay_order_id, razorpay_payment_id, razorpay_subscription_id, razorpay_signature, method,
          purpose, verified_at, raw_meta)
        values (${membership.id}, ${membership.user_id}, ${planId}, ${amountInr}, 'INR', 'captured', 'razorpay',
          ${orderId}, ${input.paymentId}, ${input.subscriptionId}, ${input.signature ?? null}, ${input.method ?? null},
          'subscription', now(), ${input.raw ? tx.json(input.raw as never) : null})
        returning id
      `;
      paymentId = inserted[0].id;
    }

    if (CLOSED_MEMBERSHIP_STATES.has((membership.status || '').toLowerCase())) {
      // A mandate charge arrived for a cancelled/refunded membership: record the captured payment so it can
      // be refunded, but never re-activate the membership or switch auto-renew back on.
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.subscription_charge_closed_membership', 'payments', ${paymentId}, ${
          tx.json({ subscription_id: input.subscriptionId, payment_id: input.paymentId, membership_id: membership.id, membership_status: membership.status, via: input.via } as never)
        })
      `;
      return { applied: false, paymentId, membershipId: membership.id, reason: 'membership_closed' };
    }

    const applied = await applyPaymentToMembership(
      tx,
      membership,
      { planId: paymentPlanId, amountInr, purpose: 'subscription', subscription: true, subscriptionId: input.subscriptionId },
      new Date(),
    );
    const after = await tx<{ expiry_date: string | null }[]>`
      select expiry_date::text from public.memberships where id = ${membership.id}
    `;
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:razorpay', 'payment.subscription_charged', 'payments', ${paymentId}, ${
        tx.json({ subscription_id: input.subscriptionId, payment_id: input.paymentId, via: input.via, expiry: after[0]?.expiry_date ?? null } as never)
      })
    `;
    return { applied: true, paymentId, membershipId: membership.id, expiryDate: after[0]?.expiry_date ?? null, staleSubscriptionId: applied.staleSubscriptionId };
  });
}

/**
 * Pure, monotonic merge of a Razorpay subscription state event into the membership's stored state.
 *  - cancelled / completed are final;
 *  - a delayed "authenticated" can only move '' / created -> authenticated (never downgrade a live mandate);
 *  - a delayed "activated" cannot downgrade active / resumed / paused / halted;
 *  - cancel_at_cycle_end is never turned back into an active state (only cancelled/completed/halted may move it);
 *  - "resumed" stores active, "paused"/"halted" switch auto-renew off.
 */
export function mergeSubscriptionState(
  current: { subscription_status?: string | null; auto_renew?: boolean | null },
  patch: { subscriptionStatus: string; autoRenew?: boolean },
): { subscriptionStatus: string; autoRenew: boolean } {
  const cur = (current.subscription_status || '').toLowerCase();
  const inc = (patch.subscriptionStatus || '').toLowerCase();
  const curAuto = Boolean(current.auto_renew);
  if (cur === 'cancelled' || cur === 'completed') return { subscriptionStatus: cur, autoRenew: false };
  if (inc === 'cancelled' || inc === 'completed') return { subscriptionStatus: inc, autoRenew: false };
  if (cur === 'cancel_at_cycle_end' && inc !== 'halted') {
    return { subscriptionStatus: 'cancel_at_cycle_end', autoRenew: false };
  }
  if (inc === 'authenticated') {
    if (cur === '' || cur === 'created' || cur === 'authenticated') {
      return { subscriptionStatus: 'authenticated', autoRenew: true };
    }
    return { subscriptionStatus: cur, autoRenew: curAuto };
  }
  if (inc === 'activated') {
    if (cur === '' || cur === 'created' || cur === 'authenticated' || cur === 'activated') {
      return { subscriptionStatus: 'activated', autoRenew: true };
    }
    return { subscriptionStatus: cur, autoRenew: curAuto };
  }
  if (inc === 'resumed') return { subscriptionStatus: 'active', autoRenew: true };
  if (inc === 'paused') {
    if (cur === 'halted') return { subscriptionStatus: 'halted', autoRenew: false };
    return { subscriptionStatus: 'paused', autoRenew: false };
  }
  if (inc === 'halted') return { subscriptionStatus: 'halted', autoRenew: false };
  return { subscriptionStatus: inc, autoRenew: patch.autoRenew ?? curAuto };
}

/**
 * Update subscription state coming from Razorpay webhooks or the cancel action. Never activates a
 * membership by itself. Uses mergeSubscriptionState under a row lock so delayed events cannot regress
 * a cancelled/completed/cancel-at-cycle-end/halted mandate.
 */
export async function updateSubscriptionState(
  subscriptionId: string,
  patch: { subscriptionStatus: string; autoRenew?: boolean; cancelled?: boolean; planId?: string | null },
) {
  const sql = getSql();
  await sql.begin(async (tx) => {
    const rows = await tx<{ id: string; subscription_status: string | null; auto_renew: boolean | null }[]>`
      select id, subscription_status, auto_renew from public.memberships
      where razorpay_subscription_id = ${subscriptionId} for update
    `;
    for (const row of rows) {
      const next = mergeSubscriptionState(row, patch);
      const cancelledAt =
        patch.cancelled === true || next.subscriptionStatus === 'cancelled' ? new Date() : null;
      await tx`
        update public.memberships set
          subscription_status = ${next.subscriptionStatus},
          auto_renew = ${next.autoRenew},
          razorpay_plan_id = coalesce(${patch.planId ?? null}, razorpay_plan_id),
          cancelled_at = case when ${cancelledAt !== null} then coalesce(cancelled_at, ${cancelledAt}) else cancelled_at end,
          updated_at = now()
        where id = ${row.id}
      `;
    }
  });
}

export async function markPaymentFailed(razorpayOrderId: string, reason: string, paymentId?: string | null) {
  const sql = getSql();
  await sql`
    update public.payments set
      status = case when status = 'captured' then status else 'failed' end,
      razorpay_payment_id = coalesce(razorpay_payment_id, ${paymentId ?? null}),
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

/**
 * A failed autopay charge: remember the reason on the pending checkout row (if any) and as an audit entry.
 * Never downgrades a captured payment and never shortens a membership - the member keeps paid time
 * until expiry; Razorpay retries the mandate and halts it if retries are exhausted.
 */
export async function markSubscriptionPaymentFailed(subscriptionId: string, paymentId: string | null, reason: string) {
  const sql = getSql();
  await sql`
    update public.payments set failure_reason = ${reason}, updated_at = now()
    where razorpay_subscription_id = ${subscriptionId} and razorpay_payment_id is null and status in ('created', 'failed')
  `;
  await sql`
    insert into public.audit_logs (actor_email, action, entity, entity_id, details)
    values ('system:razorpay', 'subscription.payment_failed', 'memberships', ${subscriptionId}, ${
      sql.json({ payment_id: paymentId, reason } as never)
    })
  `;
}

/**
 * Handle a Razorpay refund webhook (refunds are issued from the Razorpay dashboard/API by the gym).
 * A full refund marks the payment and its membership as refunded and flags the autopay mandate for
 * cancellation (the caller stops it at Razorpay immediately). Partial refunds are only recorded on the
 * payment with an audit entry - the membership stays as it is and the gym settles the difference manually.
 */
export async function markPaymentRefunded(
  paymentId: string,
  refundId?: string | null,
  refundAmountPaise?: number | null,
): Promise<{ found: boolean; full: boolean; subscriptionId: string | null; membershipId: string | null; paymentId: string | null }> {
  const sql = getSql();
  const rows = await sql<
    { id: string; status: string; amount_inr: number; membership_id: string | null; razorpay_subscription_id: string | null }[]
  >`
    select id, status, amount_inr, membership_id, razorpay_subscription_id from public.payments
    where razorpay_payment_id = ${paymentId} limit 1
  `;
  const p = rows[0];
  if (!p) return { found: false, full: false, subscriptionId: null, membershipId: null, paymentId: null };
  const full = !refundAmountPaise || refundAmountPaise >= p.amount_inr * 100;
  if (!full) {
    await sql`
      update public.payments set refund_id = coalesce(${refundId ?? null}, refund_id), updated_at = now()
      where id = ${p.id}
    `;
    await sql`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:razorpay', 'payment.partial_refund', 'payments', ${p.id}, ${
        sql.json({ payment_id: paymentId, refund_id: refundId ?? null, refund_paise: refundAmountPaise, payment_paise: p.amount_inr * 100 } as never)
      })
    `;
    return { found: true, full: false, subscriptionId: null, membershipId: p.membership_id, paymentId: p.id };
  }
  await sql.begin(async (tx) => {
    await tx`
      update public.payments set
        status = 'refunded',
        refund_id = coalesce(${refundId ?? null}, refund_id),
        refunded_at = coalesce(refunded_at, now()),
        updated_at = now()
      where id = ${p.id}
    `;
    if (p.membership_id) {
      await tx`
        update public.memberships set
          status = 'refunded',
          auto_renew = false,
          cancelled_at = coalesce(cancelled_at, now()),
          subscription_status = case
            when razorpay_subscription_id is not null then 'cancelled'
            else subscription_status
          end,
          updated_at = now()
        where id = ${p.membership_id}
      `;
    }
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:razorpay', 'payment.refunded', 'payments', ${p.id}, ${
        tx.json({ payment_id: paymentId, refund_id: refundId ?? null, membership_id: p.membership_id, subscription_id: p.razorpay_subscription_id } as never)
      })
    `;
  });
  return { found: true, full: true, subscriptionId: p.razorpay_subscription_id, membershipId: p.membership_id, paymentId: p.id };
}

export function newMockId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}
