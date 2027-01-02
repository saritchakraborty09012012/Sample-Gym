import { getSql } from './db';
import {
  fetchRazorpayPaymentRefunds,
  fetchRazorpayRefund,
  getPaymentsMode,
  razorpayRefundPaise,
  type RazorpayRefund,
} from './payments';
import { markPaymentRefunded, newMockId, stopReplacedMandate } from './fulfillment';

/**
 * D-056 automatic refund worker.
 *
 * A payment is queued by lib/fulfillment.ts in the same transaction that decides it cannot activate a
 * membership (closed/missing membership, missing plan, amount mismatch, unknown order/subscription).
 * Its status is `refund_pending` with a `refund_reason`; activation paths never accept that status, so
 * the same payment can never give both a membership and a refund.
 *
 * The worker is idempotent and safe to run concurrently:
 *  - a row is claimed with an atomic UPDATE (2 minute lease), so two workers never act on it together;
 *  - every attempt first lists the refunds that already exist at Razorpay, so a crash/timeout after the
 *    gateway accepted a refund is reconciled instead of refunded twice;
 *  - a processed refund is completed via markPaymentRefunded (which, for auto refunds, never touches an
 *    active membership paid by another payment);
 *  - failures are retried with the lease as backoff; permanent gateway errors or too many failed
 *    attempts flag `refund_needs_manual` for the gym instead of silently retrying forever.
 */

export const MAX_AUTO_REFUND_ATTEMPTS = 50;
export const AUTO_REFUND_LEASE_MINUTES = 2;

export type AutoRefundAttemptStatus = 'skipped' | 'pending' | 'refunded' | 'failed' | 'manual';

export type AutoRefundAttemptResult = {
  status: AutoRefundAttemptStatus;
  paymentRowId?: string;
  refundId?: string | null;
  error?: string;
  retryable?: boolean;
};

type AutoRefundRow = {
  id: string;
  razorpay_payment_id: string | null;
  razorpay_subscription_id: string | null;
  amount_inr: number;
  refund_amount_paise: number | string | null;
  refund_id: string | null;
  refund_attempts: number;
  gateway: string;
  refund_reason: string;
};

type RefundLike = { id: string; amount?: number | null; status?: string | null; created_at?: number | null };

/** Paise that must be returned for this payment (the captured amount stored at queue time). */
export function expectedRefundPaise(row: { amount_inr: number; refund_amount_paise?: number | string | null }): number {
  const stored = row.refund_amount_paise != null ? Number(row.refund_amount_paise) : 0;
  const raw = Number.isFinite(stored) && stored > 0 ? stored : Number(row.amount_inr) * 100;
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
}

/**
 * Pure summary of the refunds Razorpay already has for a payment.
 *  - processed: processed refunds cover the full expected amount -> complete the payment;
 *  - pending: at least one refund is still in flight (or covers only part with more in flight) -> wait;
 *  - partial_manual: a processed refund exists but does not cover the full amount and nothing is in
 *    flight (an admin/dashboard partial refund raced with the automatic refund) -> manual review;
 *  - none: no non-failed refund exists -> safe to create the full refund.
 */
export function classifyExistingRefunds(
  refunds: RefundLike[],
  expectedPaise: number,
): { state: 'none' | 'pending' | 'processed' | 'partial_manual'; refundId: string | null; processedPaise: number; inFlightPaise: number } {
  const ordered = [...refunds].sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0));
  const active = ordered.filter((r) => String(r.status || '').toLowerCase() !== 'failed');
  const processed = active.filter((r) => String(r.status || '').toLowerCase() === 'processed');
  const inFlight = active.filter((r) => String(r.status || '').toLowerCase() !== 'processed');
  const sum = (list: RefundLike[]) => list.reduce((n, r) => n + Math.max(0, Math.round(Number(r.amount) || 0)), 0);
  const processedPaise = sum(processed);
  const inFlightPaise = sum(inFlight);
  const latestProcessed = processed.length ? processed[processed.length - 1].id : null;
  const latestInFlight = inFlight.length ? inFlight[inFlight.length - 1].id : null;
  if (processedPaise >= expectedPaise && processedPaise > 0) {
    return { state: 'processed', refundId: latestProcessed, processedPaise, inFlightPaise };
  }
  if (inFlight.length) {
    return { state: 'pending', refundId: latestInFlight || latestProcessed, processedPaise, inFlightPaise };
  }
  if (processedPaise > 0) {
    return { state: 'partial_manual', refundId: latestProcessed, processedPaise, inFlightPaise };
  }
  return { state: 'none', refundId: null, processedPaise: 0, inFlightPaise: 0 };
}

/** Razorpay 4xx errors (other than timeouts/conflicts/rate limits) will not get better by retrying. */
export function isPermanentRazorpayRefundError(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  if (typeof status !== 'number') return false;
  if (status === 408 || status === 409 || status === 425 || status === 429) return false;
  return status >= 400 && status < 500;
}

async function writeAudit(action: string, entityId: string, details: Record<string, unknown>) {
  try {
    const sql = getSql();
    await sql`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('system:payments', ${action}, 'payments', ${entityId}, ${sql.json(details as never)})
    `;
  } catch {
    /* audit must never break the refund worker */
  }
}

async function failAutoRefund(row: AutoRefundRow, message: string, permanent: boolean): Promise<AutoRefundAttemptResult> {
  const sql = getSql();
  const attempts = Number(row.refund_attempts || 0) + 1;
  const manual = permanent || attempts >= MAX_AUTO_REFUND_ATTEMPTS;
  const error = message.slice(0, 500);
  const updated = await sql<{ id: string }[]>`
    update public.payments set
      refund_attempts = ${attempts},
      refund_last_error = ${error},
      refund_needs_manual = ${manual},
      updated_at = now()
    where id = ${row.id} and status = 'refund_pending'
    returning id
  `;
  // The row may have been completed by a refund webhook while this attempt was running: then the
  // failure is history, not something the gym needs to act on.
  if (!updated.length) return { status: 'skipped', paymentRowId: row.id, refundId: row.refund_id };
  await writeAudit(manual ? 'payment.auto_refund_manual_required' : 'payment.auto_refund_failed', row.id, {
    reason: row.refund_reason,
    payment_id: row.razorpay_payment_id,
    attempts,
    error,
    permanent,
  });
  return {
    status: manual ? 'manual' : 'failed',
    paymentRowId: row.id,
    error,
    retryable: !manual,
  };
}

async function markManual(row: AutoRefundRow, refundId: string | null, error: string): Promise<AutoRefundAttemptResult> {
  const sql = getSql();
  const updated = await sql<{ id: string }[]>`
    update public.payments set
      refund_needs_manual = true,
      refund_last_error = ${error},
      refund_id = coalesce(${refundId}, refund_id),
      updated_at = now()
    where id = ${row.id} and status = 'refund_pending'
    returning id
  `;
  if (!updated.length) return { status: 'skipped', paymentRowId: row.id, refundId: row.refund_id };
  await writeAudit('payment.auto_refund_manual_required', row.id, {
    reason: row.refund_reason,
    payment_id: row.razorpay_payment_id,
    refund_id: refundId,
    error,
  });
  return { status: 'manual', paymentRowId: row.id, refundId, error, retryable: false };
}

async function completeAutoRefund(row: AutoRefundRow, refundId: string | null): Promise<AutoRefundAttemptResult> {
  if (!row.razorpay_payment_id) return failAutoRefund(row, 'missing payment reference', true);
  const res = await markPaymentRefunded(row.razorpay_payment_id, refundId, expectedRefundPaise(row));
  if (!res.found) return failAutoRefund(row, 'payment row not found for refund completion', true);
  if (res.full && res.subscriptionId) {
    await stopReplacedMandate(res.subscriptionId, 'auto-refund:completed', false);
  }
  if (res.full) return { status: 'refunded', paymentRowId: row.id, refundId: refundId ?? row.refund_id };
  // Partial refund only recorded; keep waiting / manual review on the next claim.
  return { status: 'pending', paymentRowId: row.id, refundId: refundId ?? row.refund_id };
}

/**
 * Attempt the automatic refund for one payment row. Returns skipped when the row is not queued, not due
 * (lease/backoff), already manual, or already finished. Never throws for gateway errors.
 */
export async function attemptAutoRefund(paymentRowId: string): Promise<AutoRefundAttemptResult> {
  const sql = getSql();
  let row: AutoRefundRow | undefined;
  try {
    const claimed = await sql<AutoRefundRow[]>`
      update public.payments set refund_attempted_at = now(), updated_at = now()
      where id = ${paymentRowId}
        and status = 'refund_pending'
        and refund_reason is not null
        and refund_needs_manual = false
        and refund_attempts < ${MAX_AUTO_REFUND_ATTEMPTS}
        and (refund_attempted_at is null or refund_attempted_at < now() - (${AUTO_REFUND_LEASE_MINUTES} * interval '1 minute'))
      returning id, razorpay_payment_id, razorpay_subscription_id, amount_inr, refund_amount_paise,
                refund_id, refund_attempts, gateway, refund_reason
    `;
    row = claimed[0];
  } catch (err) {
    console.error('[refunds] claim failed', paymentRowId, err instanceof Error ? err.message : err);
    return { status: 'failed', paymentRowId, retryable: true, error: 'claim_failed' };
  }
  if (!row) return { status: 'skipped', paymentRowId };

  const amountPaise = expectedRefundPaise(row);
  if (!row.razorpay_payment_id || amountPaise <= 0) {
    return failAutoRefund(row, 'missing payment reference or refund amount', true);
  }

  // Local mock gateway (never used in production): record the simulated refund immediately.
  if (row.gateway === 'mock') {
    try {
      const mockRefundId = newMockId('auto_refund');
      const res = await markPaymentRefunded(row.razorpay_payment_id, mockRefundId, amountPaise);
      if (!res.found) return failAutoRefund(row, 'payment row not found for mock refund', true);
      await sql`
        update public.payments set refund_attempts = refund_attempts + 1, updated_at = now()
        where id = ${row.id} and refund_attempts = ${row.refund_attempts}
      `;
      return { status: 'refunded', paymentRowId: row.id, refundId: mockRefundId };
    } catch (err) {
      return failAutoRefund(row, err instanceof Error ? err.message : 'mock refund failed', false);
    }
  }
  if (row.gateway !== 'razorpay') {
    return failAutoRefund(row, 'unsupported gateway for automatic refund', true);
  }
  if (getPaymentsMode() !== 'razorpay') {
    return failAutoRefund(row, 'Razorpay payments are not configured', false);
  }

  try {
    // 1) Reconcile with the gateway first: never issue a second refund for a payment that already has one.
    const refunds = await fetchRazorpayPaymentRefunds(row.razorpay_payment_id);
    const summary = classifyExistingRefunds(refunds, amountPaise);

    if (summary.state === 'none' && row.refund_id) {
      // A stored refund id is missing from the list (possibly failed and omitted): verify it directly
      // before creating a fresh refund so a gateway hiccup cannot cause a double refund.
      try {
        const single = await fetchRazorpayRefund(row.refund_id);
        const check = classifyExistingRefunds([single], amountPaise);
        if (check.state === 'processed') {
          return await completeAutoRefund(row, check.refundId);
        }
        if (check.state === 'pending') {
          await sql`
            update public.payments set refund_id = ${check.refundId}, refund_last_error = null, updated_at = now()
            where id = ${row.id} and status = 'refund_pending'
          `;
          return { status: 'pending', paymentRowId: row.id, refundId: check.refundId };
        }
        if (check.state === 'partial_manual') {
          return await markManual(row, check.refundId, 'partial_refund_exists');
        }
      } catch (err) {
        const status = (err as { status?: number } | null)?.status;
        if (status !== 404) throw err;
      }
      // The stored refund is failed / missing at Razorpay: clear it before creating the refund.
      await sql`
        update public.payments set refund_id = null, updated_at = now()
        where id = ${row.id} and status = 'refund_pending' and refund_id = ${row.refund_id}
      `;
    }

    if (summary.state === 'processed') {
      return await completeAutoRefund(row, summary.refundId);
    }
    if (summary.state === 'pending') {
      await sql`
        update public.payments set refund_id = coalesce(${summary.refundId}, refund_id), refund_last_error = null, updated_at = now()
        where id = ${row.id} and status = 'refund_pending'
      `;
      return { status: 'pending', paymentRowId: row.id, refundId: summary.refundId };
    }
    if (summary.state === 'partial_manual') {
      return await markManual(row, summary.refundId, 'partial_refund_exists');
    }

    // 2) No active refund exists: request the full captured amount from Razorpay.
    const refund = await razorpayRefundPaise(row.razorpay_payment_id, amountPaise, {
      gym: 'club-t3-sec4',
      auto: '1',
      reason: row.refund_reason,
    });
    const refundStatus = String(refund.status || '').toLowerCase();
    if (refundStatus === 'failed') {
      await sql`
        update public.payments set
          refund_attempts = ${Number(row.refund_attempts || 0) + 1},
          refund_last_error = 'gateway_refund_failed',
          refund_id = null,
          updated_at = now()
        where id = ${row.id} and status = 'refund_pending'
      `;
      await writeAudit('payment.auto_refund_failed', row.id, {
        reason: row.refund_reason,
        payment_id: row.razorpay_payment_id,
        refund_id: refund.id,
        error: 'gateway_refund_failed',
      });
      return { status: 'failed', paymentRowId: row.id, refundId: refund.id, error: 'gateway_refund_failed', retryable: true };
    }
    await sql`
      update public.payments set
        refund_id = ${refund.id},
        refund_attempts = ${Number(row.refund_attempts || 0) + 1},
        refund_last_error = null,
        updated_at = now()
      where id = ${row.id} and status = 'refund_pending'
    `;
    if (refundStatus === 'processed') {
      return await completeAutoRefund({ ...row, refund_id: refund.id, refund_attempts: Number(row.refund_attempts || 0) + 1 }, refund.id);
    }
    return { status: 'pending', paymentRowId: row.id, refundId: refund.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'refund request failed';
    return failAutoRefund(row, message, isPermanentRazorpayRefundError(err));
  }
}

/** Process every due automatic refund task (used by the scheduled retry cron; safe to call any time). */
export async function runDueAutoRefunds(limit = 10): Promise<{
  due: number;
  skipped: number;
  pending: number;
  refunded: number;
  failed: number;
  manual: number;
}> {
  const sql = getSql();
  const capped = Math.max(1, Math.min(50, Math.floor(limit)));
  const due = await sql<{ id: string }[]>`
    select id from public.payments
    where status = 'refund_pending'
      and refund_reason is not null
      and refund_needs_manual = false
      and refund_attempts < ${MAX_AUTO_REFUND_ATTEMPTS}
      and (refund_attempted_at is null or refund_attempted_at < now() - (${AUTO_REFUND_LEASE_MINUTES} * interval '1 minute'))
    order by refund_requested_at asc nulls last, created_at asc
    limit ${capped}
  `;
  const out = { due: due.length, skipped: 0, pending: 0, refunded: 0, failed: 0, manual: 0 };
  for (const r of due) {
    const res = await attemptAutoRefund(r.id);
    if (res.status === 'skipped') out.skipped += 1;
    else if (res.status === 'pending') out.pending += 1;
    else if (res.status === 'refunded') out.refunded += 1;
    else if (res.status === 'manual') out.manual += 1;
    else out.failed += 1;
  }
  return out;
}

/** Read-only counts for the Mechanic Agent health check. */
export async function getAutoRefundCounts(): Promise<{
  pending: number;
  retrying: number;
  inProgress: number;
  manual: number;
  exhausted: number;
}> {
  const sql = getSql();
  const rows = await sql<{ pending: number; retrying: number; in_progress: number; manual: number; exhausted: number }[]>`
    select
      count(*) filter (where refund_needs_manual = false and refund_attempts < ${MAX_AUTO_REFUND_ATTEMPTS})::int as pending,
      count(*) filter (where refund_needs_manual = false and refund_attempts < ${MAX_AUTO_REFUND_ATTEMPTS} and refund_last_error is not null)::int as retrying,
      count(*) filter (where refund_needs_manual = false and refund_attempts < ${MAX_AUTO_REFUND_ATTEMPTS} and refund_last_error is null and refund_id is not null)::int as in_progress,
      count(*) filter (where refund_needs_manual = true)::int as manual,
      count(*) filter (where refund_needs_manual = false and refund_attempts >= ${MAX_AUTO_REFUND_ATTEMPTS})::int as exhausted
    from public.payments
    where status = 'refund_pending' and refund_reason is not null
  `;
  const r = rows[0];
  return {
    pending: r?.pending ?? 0,
    retrying: r?.retrying ?? 0,
    inProgress: r?.in_progress ?? 0,
    manual: r?.manual ?? 0,
    exhausted: r?.exhausted ?? 0,
  };
}

export type { RazorpayRefund };
