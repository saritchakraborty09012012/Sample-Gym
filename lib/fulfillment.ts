import crypto from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { getSql } from './db';
import {
  cancelRazorpaySubscription,
  getPaymentsMode,
  isSubscriptionAlreadyStoppedError,
  shouldRefundActiveMemberPayment,
} from './payments';
import { phoneDigits10 } from './account-rules';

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

/**
 * D-056: why a captured payment cannot be applied to a membership and is queued for an automatic refund.
 * Every one of these is a stuck capture: the money left the customer but no membership benefit was granted.
 */
export type AutoRefundReason =
  | 'membership_closed'
  | 'membership_missing'
  | 'membership_active'
  | 'plan_missing'
  | 'amount_mismatch'
  | 'unknown_subscription'
  | 'unknown_order';

export type AutoRefundQueueResult = {
  queued: boolean;
  already?: boolean;
  paymentRowId?: string;
  reason?: AutoRefundReason;
  subscriptionId?: string | null;
  amountPaise?: number;
};

type MembershipRow = {
  id: string;
  user_id: string | null;
  plan_id: string | null;
  member_email: string | null;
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
 * D-064: every paid online purchase automatically adds the buyer to the member list.
 * A guest checkout already carries the buyer's name, email and mobile number, so once the payment is
 * captured and the membership activated we create (or refresh) a pending member invite in
 * account_registry. The buyer only has to open /account/signup (pre-filled) and create a password.
 * Admin-added registry rows, active accounts, removed accounts and admin/trainer accounts are never
 * modified here; offline/desk memberships still get their email added by an admin in the Members tab.
 */
export async function ensureMemberInviteForPurchaseTx(tx: TransactionSql, membershipId: string): Promise<void> {
  const rows = await tx<
    { user_id: string | null; member_email: string | null; member_name: string | null; member_phone: string | null }[]
  >`
    select user_id, member_email, member_name, member_phone from public.memberships where id = ${membershipId} limit 1
  `;
  const m = rows[0];
  if (!m || m.user_id) return;
  const email = (m.member_email || '').trim().toLowerCase();
  if (!email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  const fullName = (m.member_name || '').trim().slice(0, 80) || null;
  const phone = phoneDigits10(m.member_phone || '') || null;

  const existing = await tx<{ id: string; kind: string; status: string }[]>`
    select id, kind, status from public.account_registry where email = ${email} limit 1 for update
  `;
  if (existing[0]) {
    const e = existing[0];
    // Keep an admin-added invite or an existing active account untouched; never revive a removed one.
    if (e.kind !== 'member' || e.status !== 'pending') return;
    await tx`
      update public.account_registry
      set full_name = coalesce(nullif(full_name, ''), ${fullName}),
          phone = coalesce(nullif(phone, ''), ${phone}),
          updated_at = now()
      where id = ${e.id}
    `;
    return;
  }

  const inserted = await tx<{ id: string }[]>`
    insert into public.account_registry (email, kind, full_name, phone, status, added_by_email)
    values (${email}, 'member', ${fullName}, ${phone}, 'pending', 'system:online_payment')
    on conflict (email) do nothing
    returning id
  `;
  if (inserted[0]) {
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:payments', 'member.auto_added_from_payment', 'account_registry', ${inserted[0].id}, ${
        tx.json({ email, membership_id: membershipId, source: 'online_payment' } as never)
      })
    `;
  }
}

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
): Promise<{ applied: boolean; staleSubscriptionId: string | null }> {
  const planId = payment.planId || membership.plan_id;
  // Without a plan the membership term cannot be computed: never report a captured payment as applied.
  if (!planId) return { applied: false, staleSubscriptionId: null };
  const plans = await tx<{ duration_months: number | null; auto_renew: boolean }[]>`
    select duration_months, auto_renew from public.membership_plans where id = ${planId} limit 1
  `;
  if (!plans[0]) return { applied: false, staleSubscriptionId: null };
  const months = plans[0].duration_months ?? 1;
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
  // D-064: a paid guest purchase becomes a pending member invite in the same transaction.
  if (!membership.user_id) {
    await ensureMemberInviteForPurchaseTx(tx, membership.id);
  }
  return { applied: true, staleSubscriptionId };
}

/**
 * D-056: atomically park a captured-but-unusable payment in `refund_pending` with an auto-refund task.
 * The caller must be inside the transaction that locked the payment row for update, and must NOT have
 * activated any membership for this payment. Activation paths only ever accept `created`/`failed` rows,
 * so once this status is written the payment can never grant a membership and still be refunded.
 */
async function queueAutoRefundTx(
  tx: TransactionSql,
  paymentRowId: string,
  input: {
    reason: AutoRefundReason;
    razorpayPaymentId: string;
    refundAmountPaise: number;
    signature?: string | null;
    method?: string | null;
    raw?: unknown;
    orderId?: string | null;
  },
): Promise<number> {
  const amountPaise = Math.max(1, Math.round(input.refundAmountPaise));
  await tx`
    update public.payments set
      status = 'refund_pending',
      razorpay_payment_id = ${input.razorpayPaymentId},
      razorpay_signature = coalesce(${input.signature ?? null}, razorpay_signature),
      method = coalesce(${input.method ?? null}, method),
      failure_reason = null,
      verified_at = coalesce(verified_at, now()),
      raw_meta = coalesce(${input.raw ? tx.json(input.raw as never) : null}, raw_meta),
      refund_reason = ${input.reason},
      refund_amount_paise = ${amountPaise},
      refund_requested_at = coalesce(refund_requested_at, now()),
      refund_last_error = null,
      updated_at = now()
    where id = ${paymentRowId}
  `;
  await tx`
    insert into public.audit_logs (actor_email, action, entity, entity_id, details)
    values ('system:payments', 'payment.auto_refund_queued', 'payments', ${paymentRowId}, ${
      tx.json({
        reason: input.reason,
        payment_id: input.razorpayPaymentId,
        order_id: input.orderId ?? null,
        amount_paise: amountPaise,
      } as never)
    })
  `;
  return amountPaise;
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
  refundQueued?: boolean;
  refundReason?: AutoRefundReason;
  refundSubscriptionId?: string | null;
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
        razorpay_subscription_id: string | null;
      }[]
    >`
      select id, membership_id, plan_id, amount_inr, status, purpose, razorpay_payment_id, razorpay_subscription_id
      from public.payments
      where razorpay_order_id = ${input.razorpayOrderId} for update
    `;
    const payment = payments[0];
    if (!payment) return { applied: false, reason: 'unknown_order' };
    // captured / refund_pending / refunded are final for activation. In particular a payment queued for
    // an automatic refund can NEVER be applied to a membership later, so nobody gets both.
    if (payment.status === 'captured' || payment.status === 'refund_pending' || payment.status === 'refunded') {
      return { applied: false, reason: 'already_recorded', paymentId: payment.id, membershipId: payment.membership_id ?? undefined };
    }
    // Never let one gateway payment id settle two payment rows. The gateway payment id belongs to the
    // other row, so this is not auto-refunded (that would claw back the other order's legitimate payment).
    const dup = await tx<{ id: string }[]>`
      select id from public.payments where razorpay_payment_id = ${input.razorpayPaymentId} and id <> ${payment.id} limit 1
    `;
    if (dup[0]) {
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:payments', 'payment.duplicate_gateway_id_rejected', 'payments', ${payment.id}, ${
          tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, existing_payment_row: dup[0].id } as never)
        })
      `;
      return { applied: false, reason: 'duplicate_payment', paymentId: payment.id, membershipId: payment.membership_id ?? undefined };
    }

    // Work out BEFORE writing 'captured' whether the membership can actually receive this payment.
    const membershipId = payment.membership_id ?? undefined;
    let membership: MembershipRow | null = null;
    let stuckReason: AutoRefundReason | null = null;
    if (!membershipId) {
      stuckReason = 'membership_missing';
    } else {
      const mRows = await tx<MembershipRow[]>`
        select id, user_id, plan_id, member_email, status, start_date::text, expiry_date::text, razorpay_subscription_id, subscription_status
        from public.memberships where id = ${membershipId} for update
      `;
      membership = mRows[0] ?? null;
      if (!membership) stuckReason = 'membership_missing';
      else if (CLOSED_MEMBERSHIP_STATES.has((membership.status || '').toLowerCase())) stuckReason = 'membership_closed';
      else if (!(payment.plan_id || membership.plan_id)) stuckReason = 'plan_missing';
      if (membership && !stuckReason) {
        // D-066: a one-time payment for a member who is still covered (this membership or another
        // active membership under the same email / account) is never applied - the money is queued
        // for an automatic refund instead. Autopay cycle charges are handled separately and still
        // stack the next term on top of the current one.
        const todayIso = istDate(new Date());
        const emailLower = (membership.member_email || '').trim().toLowerCase();
        const otherActive = await tx<{ id: string }[]>`
          select o.id from public.memberships o
          where o.id <> ${membership.id}
            and o.status in ('active', 'expiring')
            and (o.expiry_date is null or o.expiry_date >= ${todayIso})
            and (
              (${membership.user_id}::uuid is not null and o.user_id = ${membership.user_id}::uuid)
              or (${emailLower} <> '' and lower(btrim(coalesce(o.member_email, ''))) = ${emailLower})
            )
          limit 1
        `;
        if (
          shouldRefundActiveMemberPayment({
            targetStatus: membership.status,
            targetExpiry: membership.expiry_date,
            anotherActiveMembership: Boolean(otherActive[0]),
            todayIso,
          })
        ) {
          stuckReason = 'membership_active';
        }
      }
    }

    if (stuckReason) {
      // The money was captured, but the membership cannot be activated. Atomically park the payment in
      // refund_pending (never 'captured', never applied) so the refund worker returns the full amount.
      await queueAutoRefundTx(tx, payment.id, {
        reason: stuckReason,
        razorpayPaymentId: input.razorpayPaymentId,
        refundAmountPaise: payment.amount_inr * 100,
        signature: input.signature ?? null,
        method: input.method ?? null,
        raw: input.raw,
        orderId: input.razorpayOrderId,
      });
      if (stuckReason === 'membership_closed' && membership) {
        await tx`
          insert into public.audit_logs (actor_email, action, entity, entity_id, details)
          values ('system:payments', 'payment.captured_closed_membership', 'payments', ${payment.id}, ${
            tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, membership_id: membership.id, membership_status: membership.status } as never)
          })
        `;
      }
      if (stuckReason === 'membership_active' && membership) {
        await tx`
          insert into public.audit_logs (actor_email, action, entity, entity_id, details)
          values ('system:payments', 'payment.captured_active_member_refused', 'payments', ${payment.id}, ${
            tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, membership_id: membership.id, membership_status: membership.status, expiry_date: membership.expiry_date } as never)
          })
        `;
      }
      return {
        applied: false,
        reason: stuckReason,
        paymentId: payment.id,
        membershipId,
        refundQueued: true,
        refundReason: stuckReason,
        refundSubscriptionId: payment.razorpay_subscription_id ?? null,
      };
    }

    // Only an activatable payment is ever marked captured.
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
    let staleSubscriptionId: string | null = null;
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
      if (!res.applied) {
        // Defensive: plan vanished between the check and the apply. Convert to an automatic refund in
        // the same transaction; applyPaymentToMembership wrote nothing, so no membership benefit exists.
        await queueAutoRefundTx(tx, payment.id, {
          reason: 'plan_missing',
          razorpayPaymentId: input.razorpayPaymentId,
          refundAmountPaise: payment.amount_inr * 100,
          signature: input.signature ?? null,
          method: input.method ?? null,
          raw: input.raw,
          orderId: input.razorpayOrderId,
        });
        return {
          applied: false,
          reason: 'plan_missing',
          paymentId: payment.id,
          membershipId,
          refundQueued: true,
          refundReason: 'plan_missing',
          refundSubscriptionId: payment.razorpay_subscription_id ?? null,
        };
      }
      staleSubscriptionId = res.staleSubscriptionId;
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
  refundQueued?: boolean;
  refundReason?: AutoRefundReason;
  refundSubscriptionId?: string | null;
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

    let membership: MembershipRow | null = null;
    if (membershipId) {
      const mRows = await tx<MembershipRow[]>`
        select id, user_id, plan_id, member_email, status, start_date::text, expiry_date::text, razorpay_subscription_id, subscription_status
        from public.memberships where id = ${membershipId} for update
      `;
      membership = mRows[0] ?? null;
    }
    // Re-check now that the payment / membership rows are locked: a concurrent delivery (webhook + verify)
    // may have just recorded this gateway payment id.
    const doneAfterLock = await tx<{ id: string; membership_id: string | null }[]>`
      select id, membership_id from public.payments where razorpay_payment_id = ${input.paymentId} limit 1
    `;
    if (doneAfterLock[0]) return { applied: false, reason: 'already_recorded', paymentId: doneAfterLock[0].id, membershipId: membership?.id ?? doneAfterLock[0].membership_id ?? undefined };

    const gatewayAmountPaise = input.amountPaise && input.amountPaise > 0 ? Math.round(input.amountPaise) : 0;
    const planId = pending?.plan_id || membership?.plan_id || null;
    const plans = planId
      ? await tx<{ price_inr: number | null }[]>`select price_inr from public.membership_plans where id = ${planId} limit 1`
      : [];
    const expectedAmountInr = (pending?.amount_inr && pending.amount_inr > 0 ? pending.amount_inr : 0) || plans[0]?.price_inr || 0;

    const queueStuck = async (
      reason: AutoRefundReason,
      amountPaise: number,
      targetPlanId: string | null,
      targetMembershipId: string | null,
    ) => {
      let orderId = input.orderId || null;
      if (orderId) {
        const taken = await tx<{ id: string }[]>`select id from public.payments where razorpay_order_id = ${orderId} limit 1`;
        if (taken[0] && taken[0].id !== pending?.id) orderId = null;
      }
      let paymentRowId: string;
      if (pending) {
        if (orderId) {
          await tx`update public.payments set razorpay_order_id = coalesce(razorpay_order_id, ${orderId}) where id = ${pending.id}`;
        }
        paymentRowId = pending.id;
      } else {
        const amountInr = Math.max(1, Math.round(Math.max(1, amountPaise) / 100));
        const inserted = await tx<{ id: string }[]>`
          insert into public.payments (membership_id, user_id, plan_id, amount_inr, currency, status, gateway,
            razorpay_order_id, razorpay_subscription_id, method, purpose)
          values (${targetMembershipId}, ${membership?.user_id ?? null}, ${targetPlanId}, ${amountInr}, 'INR', 'created', 'razorpay',
            ${orderId}, ${input.subscriptionId}, ${input.method ?? null}, 'subscription')
          returning id
        `;
        paymentRowId = inserted[0].id;
      }
      await queueAutoRefundTx(tx, paymentRowId, {
        reason,
        razorpayPaymentId: input.paymentId,
        refundAmountPaise: amountPaise,
        signature: input.signature ?? null,
        method: input.method ?? null,
        raw: input.raw,
        orderId: input.orderId ?? null,
      });
      return {
        applied: false,
        reason,
        paymentId: paymentRowId,
        membershipId: targetMembershipId ?? undefined,
        refundQueued: true,
        refundReason: reason,
        refundSubscriptionId: input.subscriptionId,
      };
    };

    if (!membership) {
      // No membership can receive this charge. Settle the checkout row (or create an orphan ledger row)
      // as a refund task so the money goes back to the original payment method.
      const amountPaise = gatewayAmountPaise || expectedAmountInr * 100;
      if (amountPaise <= 0) {
        await tx`
          insert into public.audit_logs (actor_email, action, entity, entity_id, details)
          values ('system:razorpay', 'payment.auto_refund_skipped_missing_amount', 'payments', ${pending?.id ?? input.subscriptionId}, ${
            tx.json({ subscription_id: input.subscriptionId, payment_id: input.paymentId, via: input.via } as never)
          })
        `;
        return { applied: false, reason: pending ? 'membership_missing' : 'unknown_subscription' };
      }
      return queueStuck(
        pending ? 'membership_missing' : 'unknown_subscription',
        amountPaise,
        pending?.plan_id ?? null,
        pending?.membership_id ?? null,
      );
    }

    // A settled charge must match the price stored in our database; never credit a short/partial payment.
    // The full gateway-captured amount is queued for an automatic refund instead.
    if (gatewayAmountPaise > 0 && expectedAmountInr > 0 && gatewayAmountPaise !== expectedAmountInr * 100) {
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.subscription_amount_mismatch', 'payments', ${pending?.id ?? membership.id}, ${
          tx.json({
            subscription_id: input.subscriptionId,
            payment_id: input.paymentId,
            via: input.via,
            expected_paise: expectedAmountInr * 100,
            got_paise: gatewayAmountPaise,
          } as never)
        })
      `;
      return queueStuck('amount_mismatch', gatewayAmountPaise, pending?.plan_id || planId, membership.id);
    }
    const gatewayAmountInr = gatewayAmountPaise > 0 ? Math.round(gatewayAmountPaise / 100) : 0;
    const amountInr = expectedAmountInr || gatewayAmountInr;
    if (amountInr <= 0) return { applied: false, membershipId: membership.id, reason: 'missing_amount' };
    const capturedPaise = gatewayAmountPaise || amountInr * 100;

    if (CLOSED_MEMBERSHIP_STATES.has((membership.status || '').toLowerCase())) {
      // A mandate charge arrived for a cancelled/refunded membership: queue an automatic refund,
      // never re-activate the membership or switch auto-renew back on.
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.subscription_charge_closed_membership', 'payments', ${pending?.id ?? membership.id}, ${
          tx.json({ subscription_id: input.subscriptionId, payment_id: input.paymentId, membership_id: membership.id, membership_status: membership.status, via: input.via } as never)
        })
      `;
      return queueStuck('membership_closed', capturedPaise, pending?.plan_id || planId, membership.id);
    }
    if (!planId || !plans[0]) {
      // Without a plan row the membership term cannot be computed, so the charge is never applied.
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.subscription_missing_plan', 'payments', ${pending?.id ?? membership.id}, ${
          tx.json({ subscription_id: input.subscriptionId, payment_id: input.paymentId, membership_id: membership.id, via: input.via } as never)
        })
      `;
      return queueStuck('plan_missing', capturedPaise, planId, membership.id);
    }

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

    const applied = await applyPaymentToMembership(
      tx,
      membership,
      { planId: paymentPlanId, amountInr, purpose: 'subscription', subscription: true, subscriptionId: input.subscriptionId },
      new Date(),
    );
    if (!applied.applied) {
      // Defensive: the plan could not be applied, so convert this charge to an automatic refund in the
      // same transaction. applyPaymentToMembership wrote nothing; the membership was never credited.
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.subscription_missing_plan', 'payments', ${paymentId}, ${
          tx.json({ subscription_id: input.subscriptionId, payment_id: input.paymentId, membership_id: membership.id, via: input.via } as never)
        })
      `;
      await queueAutoRefundTx(tx, paymentId, {
        reason: 'plan_missing',
        razorpayPaymentId: input.paymentId,
        refundAmountPaise: capturedPaise,
        signature: input.signature ?? null,
        method: input.method ?? null,
        raw: input.raw,
        orderId: input.orderId ?? null,
      });
      return {
        applied: false,
        reason: 'plan_missing',
        paymentId,
        membershipId: membership.id,
        refundQueued: true,
        refundReason: 'plan_missing',
        refundSubscriptionId: input.subscriptionId,
      };
    }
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

/**
 * D-056: a Razorpay order was captured for an amount that does not match our stored order amount.
 * The payment can never activate a membership; queue the full captured amount for an automatic refund.
 */
export async function queueOrderAmountMismatchRefund(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  gotAmountPaise: number;
  method?: string | null;
  raw?: unknown;
}): Promise<AutoRefundQueueResult> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const rows = await tx<
      { id: string; status: string; amount_inr: number; refund_reason: string | null; razorpay_subscription_id: string | null }[]
    >`
      select id, status, amount_inr, refund_reason, razorpay_subscription_id from public.payments
      where razorpay_order_id = ${input.razorpayOrderId} limit 1 for update
    `;
    const p = rows[0];
    if (!p) return { queued: false };
    if (p.refund_reason && p.refund_reason === 'amount_mismatch' && (p.status === 'refund_pending' || p.status === 'refunded')) {
      return {
        queued: true,
        already: true,
        paymentRowId: p.id,
        reason: p.refund_reason as AutoRefundReason,
        subscriptionId: p.razorpay_subscription_id,
      };
    }
    if (p.status !== 'created' && p.status !== 'pending' && p.status !== 'failed') return { queued: false };
    // A second, different captured payment id against an order already parked for refund is still
    // checked for duplicates; it is never silently accepted as the row's payment.
    const dup = await tx<{ id: string }[]>`
      select id from public.payments where razorpay_payment_id = ${input.razorpayPaymentId} and id <> ${p.id} limit 1
    `;
    if (dup[0]) {
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.duplicate_gateway_id_rejected', 'payments', ${p.id}, ${
          tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, existing_payment_row: dup[0].id } as never)
        })
      `;
      return { queued: false };
    }
    const amountPaise = Math.max(0, Math.round(input.gotAmountPaise || 0));
    if (amountPaise <= 0) return { queued: false };
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:razorpay', 'payment.amount_mismatch', 'payments', ${p.id}, ${
        tx.json({
          order_id: input.razorpayOrderId,
          payment_id: input.razorpayPaymentId,
          expected_paise: p.amount_inr * 100,
          got_paise: amountPaise,
        } as never)
      })
    `;
    await queueAutoRefundTx(tx, p.id, {
      reason: 'amount_mismatch',
      razorpayPaymentId: input.razorpayPaymentId,
      refundAmountPaise: amountPaise,
      method: input.method ?? null,
      raw: input.raw,
      orderId: input.razorpayOrderId,
    });
    return {
      queued: true,
      paymentRowId: p.id,
      reason: 'amount_mismatch',
      subscriptionId: p.razorpay_subscription_id,
      amountPaise,
    };
  });
}

/**
 * D-056: a captured Razorpay payment references an order id we have no row for. Record an orphan ledger
 * row and queue the full captured amount for an automatic refund (never activates anything).
 */
export async function queueUnknownOrderRefund(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  method?: string | null;
  raw?: unknown;
}): Promise<AutoRefundQueueResult> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const byPayment = await tx<
      { id: string; status: string; refund_reason: string | null; razorpay_subscription_id: string | null }[]
    >`
      select id, status, refund_reason, razorpay_subscription_id from public.payments
      where razorpay_payment_id = ${input.razorpayPaymentId} limit 1 for update
    `;
    if (byPayment[0]) {
      const e = byPayment[0];
      if (e.refund_reason) {
        // Already recorded as a stuck capture awaiting/after refund (pending or refunded): idempotent.
        return {
          queued: true,
          already: true,
          paymentRowId: e.id,
          reason: e.refund_reason as AutoRefundReason,
          subscriptionId: e.razorpay_subscription_id,
        };
      }
      await tx`
        insert into public.audit_logs (actor_email, action, entity, entity_id, details)
        values ('system:razorpay', 'payment.duplicate_gateway_id_rejected', 'payments', ${e.id}, ${
          tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, existing_payment_row: e.id } as never)
        })
      `;
      return { queued: false };
    }
    const byOrder = await tx<
      {
        id: string;
        status: string;
        refund_reason: string | null;
        razorpay_subscription_id: string | null;
        razorpay_payment_id: string | null;
      }[]
    >`
      select id, status, refund_reason, razorpay_subscription_id, razorpay_payment_id from public.payments
      where razorpay_order_id = ${input.razorpayOrderId} limit 1 for update
    `;
    let orderIdTakenByOtherAutoRefund = false;
    if (byOrder[0]) {
      const e = byOrder[0];
      if (e.refund_reason && (!e.razorpay_payment_id || e.razorpay_payment_id === input.razorpayPaymentId)) {
        return {
          queued: true,
          already: true,
          paymentRowId: e.id,
          reason: e.refund_reason as AutoRefundReason,
          subscriptionId: e.razorpay_subscription_id,
        };
      }
      if (e.refund_reason && e.razorpay_payment_id !== input.razorpayPaymentId) {
        // A second captured payment for an order whose earlier payment was already parked for refund.
        // Its money must be returned too; the order id is taken (unique), so keep this orphan by payment id.
        orderIdTakenByOtherAutoRefund = true;
      } else {
        return { queued: false };
      }
    }
    const amountPaise = Math.max(0, Math.round(input.amountPaise || 0));
    if (amountPaise <= 0) return { queued: false };
    const amountInr = Math.max(1, Math.round(amountPaise / 100));
    const orphanOrderId = orderIdTakenByOtherAutoRefund ? null : input.razorpayOrderId;
    const inserted = await tx<{ id: string }[]>`
      insert into public.payments (membership_id, user_id, plan_id, amount_inr, currency, status, gateway,
        razorpay_order_id, method, purpose)
      values (null, null, null, ${amountInr}, 'INR', 'created', 'razorpay', ${orphanOrderId}, ${input.method ?? null}, 'new')
      returning id
    `;
    const paymentRowId = inserted[0].id;
    await tx`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:razorpay', 'payment.unknown_order_capture', 'payments', ${paymentRowId}, ${
        tx.json({ order_id: input.razorpayOrderId, payment_id: input.razorpayPaymentId, amount_paise: amountPaise } as never)
      })
    `;
    await queueAutoRefundTx(tx, paymentRowId, {
      reason: 'unknown_order',
      razorpayPaymentId: input.razorpayPaymentId,
      refundAmountPaise: amountPaise,
      method: input.method ?? null,
      raw: input.raw,
      orderId: input.razorpayOrderId,
    });
    return { queued: true, paymentRowId, reason: 'unknown_order', amountPaise };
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
    where razorpay_order_id = ${razorpayOrderId} and status not in ('captured', 'refund_pending', 'refunded')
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
): Promise<{ found: boolean; full: boolean; subscriptionId: string | null; membershipId: string | null; paymentId: string | null; auto?: boolean }> {
  const sql = getSql();
  const rows = await sql<
    {
      id: string;
      status: string;
      amount_inr: number;
      membership_id: string | null;
      razorpay_subscription_id: string | null;
      refund_reason: string | null;
      refund_amount_paise: number | string | null;
    }[]
  >`
    select id, status, amount_inr, membership_id, razorpay_subscription_id, refund_reason, refund_amount_paise
    from public.payments where razorpay_payment_id = ${paymentId} limit 1
  `;
  const p = rows[0];
  if (!p) return { found: false, full: false, subscriptionId: null, membershipId: null, paymentId: null };
  const auto = Boolean(p.refund_reason);
  const expectedPaise = p.refund_amount_paise != null ? Number(p.refund_amount_paise) : p.amount_inr * 100;
  const full = !refundAmountPaise || refundAmountPaise >= expectedPaise;
  if (!full) {
    await sql`
      update public.payments set refund_id = coalesce(${refundId ?? null}, refund_id), updated_at = now()
      where id = ${p.id}
    `;
    await sql`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:razorpay', 'payment.partial_refund', 'payments', ${p.id}, ${
        sql.json({ payment_id: paymentId, refund_id: refundId ?? null, refund_paise: refundAmountPaise, expected_paise: expectedPaise, auto } as never)
      })
    `;
    return { found: true, full: false, subscriptionId: null, membershipId: p.membership_id, paymentId: p.id, auto };
  }
  await sql.begin(async (tx) => {
    await tx`
      update public.payments set
        status = 'refunded',
        refund_id = coalesce(${refundId ?? null}, refund_id),
        refunded_at = coalesce(refunded_at, now()),
        refund_last_error = null,
        updated_at = now()
      where id = ${p.id}
    `;
    // D-056 mutual exclusion: an automatic refund is only ever issued for a payment that NEVER activated
    // a membership. It must not revoke an active/expiring membership paid by a different payment (for
    // example a failed add-on renewal on an otherwise active member), and it must not mark the pending
    // membership as "refunded" if another checkout is still paying for it. Only the legacy/manual refund
    // path (admin or dashboard refund of a captured payment) closes the membership as before.
    if (p.membership_id && !auto) {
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
        tx.json({ payment_id: paymentId, refund_id: refundId ?? null, membership_id: p.membership_id, subscription_id: p.razorpay_subscription_id, auto, refund_reason: p.refund_reason, amount_paise: refundAmountPaise ?? null } as never)
      })
    `;
  });
  return { found: true, full: true, subscriptionId: p.razorpay_subscription_id, membershipId: p.membership_id, paymentId: p.id, auto };
}

export function newMockId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}
