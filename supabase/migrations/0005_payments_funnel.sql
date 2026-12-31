-- ============================================================================
-- Club T3 GYM - D-045: Razorpay payment funnel (orders + subscriptions / autopay)
-- Idempotent. Run with: npm run db:migrate (also paste-ready for the Supabase SQL editor).
-- ============================================================================

-- payments: what the checkout was for (new membership / renewal of the same plan / plan switch / autopay)
alter table public.payments add column if not exists purpose text not null default 'new';
alter table public.payments drop constraint if exists payments_purpose_check;
alter table public.payments
  add constraint payments_purpose_check check (purpose in ('new', 'renewal', 'switch', 'subscription'));

-- payments: a Razorpay payment id may only ever be recorded once (checkout verify + webhook + autopay charges)
do $$
begin
  if not exists (
    select 1 from public.payments
    where razorpay_payment_id is not null
    group by razorpay_payment_id
    having count(*) > 1
  ) then
    create unique index if not exists payments_razorpay_payment_unique
      on public.payments (razorpay_payment_id) where razorpay_payment_id is not null;
  end if;
end $$;

-- memberships: Razorpay subscription details (autopay mandates)
alter table public.memberships add column if not exists razorpay_plan_id text;
alter table public.memberships add column if not exists subscription_status text;

-- Razorpay subscription plan ids differ between test and live mode, so they are mapped per mode.
-- Filled by scripts/razorpay-setup.mjs (service role / server only; no public RLS policies).
create table if not exists public.razorpay_plan_map (
  id uuid primary key default gen_random_uuid(),
  plan_slug text not null references public.membership_plans(slug) on update cascade on delete cascade,
  mode text not null check (mode in ('test', 'live')),
  razorpay_plan_id text not null,
  period text not null,
  interval_count integer not null default 1,
  total_count integer not null default 12,
  amount_inr integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_slug, mode)
);
alter table public.razorpay_plan_map enable row level security;
revoke all on public.razorpay_plan_map from anon, authenticated;
drop trigger if exists razorpay_plan_map_updated_at on public.razorpay_plan_map;
create trigger razorpay_plan_map_updated_at before update on public.razorpay_plan_map
  for each row execute function public.t3_set_updated_at();
