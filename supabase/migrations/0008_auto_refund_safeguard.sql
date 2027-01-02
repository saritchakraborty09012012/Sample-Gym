-- ============================================================================
-- Club T3 GYM - D-056: automatic refund safeguard for stuck captured payments
-- A captured online payment that cannot activate a membership (closed/missing
-- membership, missing plan, amount mismatch, unknown order/subscription) is
-- parked in refund_pending with an automatic refund task. It can never be
-- applied to a membership afterwards because activation only settles
-- created/failed rows and never records a refund_pending/refunded row.
-- Idempotent. Run with: npm run db:migrate (also paste-ready for the Supabase SQL editor).
-- ============================================================================

-- Why an automatic refund was queued (null = ordinary manual/admin refund flow).
alter table public.payments add column if not exists refund_reason text;
-- How many paise the gateway actually captured and must be returned (may differ from amount_inr on a price mismatch).
alter table public.payments add column if not exists refund_amount_paise bigint;
alter table public.payments drop constraint if exists payments_refund_amount_paise_check;
alter table public.payments add constraint payments_refund_amount_paise_check
  check (refund_amount_paise is null or refund_amount_paise > 0);

alter table public.payments add column if not exists refund_requested_at timestamptz;
-- Last time a worker checked/attempted this automatic refund (also acts as a short lease).
alter table public.payments add column if not exists refund_attempted_at timestamptz;
alter table public.payments add column if not exists refund_attempts integer not null default 0;
alter table public.payments add column if not exists refund_last_error text;
-- True when automatic retries stopped (permanent gateway error / retry limit) and the gym must finish it manually.
alter table public.payments add column if not exists refund_needs_manual boolean not null default false;

create index if not exists payments_auto_refund_queue_idx
  on public.payments (refund_requested_at)
  where status = 'refund_pending' and refund_reason is not null;
