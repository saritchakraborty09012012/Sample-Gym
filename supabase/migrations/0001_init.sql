-- ============================================================================
-- Club T3 GYM — Sector 4 Branch | Supabase schema (Postgres 17 / Supabase)
-- Project: noirDemons org / club-t3-gym. Never commit credentials.
-- Run with: npm run db:migrate (idempotent)
-- ============================================================================

create extension if not exists pgcrypto;

-- ── utility: updated_at trigger ─────────────────────────────────────────────
create or replace function public.t3_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

-- ── profiles (linked to Supabase Auth) ──────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.t3_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;
revoke all on function public.t3_is_admin() from public;
grant execute on function public.t3_is_admin() to authenticated, anon;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.t3_is_admin());
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());

-- Auto-create a member profile on new auth.users row (role is NEVER taken from metadata)
create or replace function public.t3_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name',''), null),
    coalesce(nullif(new.raw_user_meta_data->>'phone',''), nullif(new.phone,''), null),
    'member'
  )
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.t3_handle_new_user();

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.t3_set_updated_at();

-- ── membership_plans ────────────────────────────────────────────────────────
create table if not exists public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  duration_months integer check (duration_months is null or duration_months > 0),
  price_inr integer check (price_inr is null or price_inr >= 0),
  joining_fee_inr integer check (joining_fee_inr is null or joining_fee_inr >= 0),
  features jsonb not null default '[]'::jsonb,
  pt_included boolean not null default false,
  seats_total integer check (seats_total is null or seats_total >= 0),
  seats_sold integer not null default 0 check (seats_sold >= 0),
  valid_from date,
  valid_to date,
  auto_renew boolean not null default false,
  active boolean not null default false,
  terms_status text not null default 'TERMS_PENDING' check (terms_status in ('VERIFIED','TERMS_PENDING')),
  terms_notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint t3_plan_public_integrity check (
    terms_status <> 'VERIFIED' or (active = false) or (price_inr is not null and duration_months is not null)
  )
);
alter table public.membership_plans enable row level security;
drop policy if exists "plans_public_verified" on public.membership_plans;
create policy "plans_public_verified" on public.membership_plans
  for select to anon, authenticated using (active = true and terms_status = 'VERIFIED');
drop policy if exists "plans_admin_all" on public.membership_plans;
create policy "plans_admin_all" on public.membership_plans
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists membership_plans_updated_at on public.membership_plans;
create trigger membership_plans_updated_at before update on public.membership_plans
  for each row execute function public.t3_set_updated_at();

-- ── offers ──────────────────────────────────────────────────────────────────
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  description text,
  price_inr integer,
  duration_months integer,
  inclusions jsonb not null default '[]'::jsonb,
  terms_notes text,
  valid_from date,
  valid_to date,
  active boolean not null default false,
  terms_status text not null default 'TERMS_PENDING' check (terms_status in ('VERIFIED','TERMS_PENDING')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.offers enable row level security;
drop policy if exists "offers_public_verified" on public.offers;
create policy "offers_public_verified" on public.offers
  for select to anon, authenticated using (active = true and terms_status = 'VERIFIED' and (valid_to is null or valid_to >= current_date));
drop policy if exists "offers_admin_all" on public.offers;
create policy "offers_admin_all" on public.offers
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists offers_updated_at on public.offers;
create trigger offers_updated_at before update on public.offers
  for each row execute function public.t3_set_updated_at();

-- ── programmes ──────────────────────────────────────────────────────────────
create table if not exists public.programmes (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  category text,
  summary text,
  details text,
  visibility text not null default 'hidden' check (visibility in ('verified','enquiry_only','hidden')),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.programmes enable row level security;
drop policy if exists "programmes_public" on public.programmes;
create policy "programmes_public" on public.programmes
  for select to anon, authenticated using (active = true and visibility in ('verified','enquiry_only'));
drop policy if exists "programmes_admin_all" on public.programmes;
create policy "programmes_admin_all" on public.programmes
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists programmes_updated_at on public.programmes;
create trigger programmes_updated_at before update on public.programmes
  for each row execute function public.t3_set_updated_at();

-- ── trainers (empty until verified + consented profiles supplied) ───────────
create table if not exists public.trainers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role_title text,
  specializations jsonb not null default '[]'::jsonb,
  bio text,
  photo_url text,
  verified boolean not null default false,
  active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.trainers enable row level security;
drop policy if exists "trainers_public_verified" on public.trainers;
create policy "trainers_public_verified" on public.trainers
  for select to anon, authenticated using (active = true and verified = true);
drop policy if exists "trainers_admin_all" on public.trainers;
create policy "trainers_admin_all" on public.trainers
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists trainers_updated_at on public.trainers;
create trigger trainers_updated_at before update on public.trainers
  for each row execute function public.t3_set_updated_at();

-- ── gallery_media ───────────────────────────────────────────────────────────
create table if not exists public.gallery_media (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  alt_text text not null,
  image_url text not null,
  category text,
  credit text,
  approved boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.gallery_media enable row level security;
drop policy if exists "gallery_public_approved" on public.gallery_media;
create policy "gallery_public_approved" on public.gallery_media
  for select to anon, authenticated using (approved = true);
drop policy if exists "gallery_admin_all" on public.gallery_media;
create policy "gallery_admin_all" on public.gallery_media
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());

-- ── site_settings (structured, reusable per gym) ────────────────────────────
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
drop policy if exists "settings_public" on public.site_settings;
create policy "settings_public" on public.site_settings
  for select to anon, authenticated using (is_public = true);
drop policy if exists "settings_admin_all" on public.site_settings;
create policy "settings_admin_all" on public.site_settings
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists site_settings_updated_at on public.site_settings;
create trigger site_settings_updated_at before update on public.site_settings
  for each row execute function public.t3_set_updated_at();

-- ── leads ───────────────────────────────────────────────────────────────────
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  goal text,
  source text not null default 'website',
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  fbclid text, fbp text, fbc text,
  consent boolean not null default false,
  consent_at timestamptz,
  status text not null default 'new' check (status in ('new','contacted','trial_booked','trial_attended','checkout_started','paid','active','expiring','renewed','lapsed','closed')),
  trial_status text not null default 'none' check (trial_status in ('none','requested','scheduled','attended','cancelled')),
  notes text,
  next_followup_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_created_at_idx on public.leads (created_at desc);
create index if not exists leads_status_idx on public.leads (status);
create index if not exists leads_phone_idx on public.leads (phone);
alter table public.leads enable row level security;
drop policy if exists "leads_admin_select" on public.leads;
create policy "leads_admin_select" on public.leads for select to authenticated using (public.t3_is_admin());
drop policy if exists "leads_admin_update" on public.leads;
create policy "leads_admin_update" on public.leads for update to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists leads_updated_at on public.leads;
create trigger leads_updated_at before update on public.leads
  for each row execute function public.t3_set_updated_at();

-- ── trials ──────────────────────────────────────────────────────────────────
create table if not exists public.trials (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  name text not null,
  phone text not null,
  email text,
  preferred_date date,
  preferred_slot text,
  interest text,
  consent boolean not null default false,
  status text not null default 'requested' check (status in ('requested','confirmed','attended','cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trials_created_at_idx on public.trials (created_at desc);
alter table public.trials enable row level security;
drop policy if exists "trials_admin_select" on public.trials;
create policy "trials_admin_select" on public.trials for select to authenticated using (public.t3_is_admin());
drop policy if exists "trials_admin_update" on public.trials;
create policy "trials_admin_update" on public.trials for update to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists trials_updated_at on public.trials;
create trigger trials_updated_at before update on public.trials
  for each row execute function public.t3_set_updated_at();

-- ── enquiries ───────────────────────────────────────────────────────────────
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  topic text,
  message text not null,
  source text not null default 'contact',
  consent boolean not null default false,
  status text not null default 'new' check (status in ('new','in_progress','resolved','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.enquiries enable row level security;
drop policy if exists "enquiries_admin_all" on public.enquiries;
create policy "enquiries_admin_all" on public.enquiries for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists enquiries_updated_at on public.enquiries;
create trigger enquiries_updated_at before update on public.enquiries
  for each row execute function public.t3_set_updated_at();

-- ── memberships ─────────────────────────────────────────────────────────────
create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  plan_id uuid references public.membership_plans(id) on delete restrict,
  member_name text not null,
  member_phone text not null,
  member_email text,
  status text not null default 'pending_payment' check (status in ('pending_payment','pending_activation','active','expiring','expired','cancelled','refunded')),
  start_date date,
  expiry_date date,
  auto_renew boolean not null default false,
  price_paid_inr integer,
  razorpay_subscription_id text,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memberships_user_idx on public.memberships (user_id);
alter table public.memberships enable row level security;
drop policy if exists "memberships_own_select" on public.memberships;
create policy "memberships_own_select" on public.memberships
  for select to authenticated using (user_id = auth.uid() or public.t3_is_admin());
drop policy if exists "memberships_admin_all" on public.memberships;
create policy "memberships_admin_all" on public.memberships
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists memberships_updated_at on public.memberships;
create trigger memberships_updated_at before update on public.memberships
  for each row execute function public.t3_set_updated_at();

-- ── payments ────────────────────────────────────────────────────────────────
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid references public.memberships(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  plan_id uuid references public.membership_plans(id) on delete restrict,
  amount_inr integer not null check (amount_inr > 0),
  currency text not null default 'INR',
  status text not null default 'created' check (status in ('created','pending','captured','failed','cancelled','refund_pending','refunded')),
  gateway text not null default 'razorpay' check (gateway in ('razorpay','mock')),
  razorpay_order_id text unique,
  razorpay_payment_id text,
  razorpay_signature text,
  razorpay_subscription_id text,
  method text,
  failure_reason text,
  verified_at timestamptz,
  refunded_at timestamptz,
  refund_id text,
  raw_meta jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_user_idx on public.payments (user_id);
create index if not exists payments_membership_idx on public.payments (membership_id);
alter table public.payments enable row level security;
drop policy if exists "payments_own_select" on public.payments;
create policy "payments_own_select" on public.payments for select to authenticated using (
  user_id = auth.uid()
  or public.t3_is_admin()
  or exists (select 1 from public.memberships m where m.id = payments.membership_id and m.user_id = auth.uid())
);
drop policy if exists "payments_admin_all" on public.payments;
create policy "payments_admin_all" on public.payments for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
drop trigger if exists payments_updated_at on public.payments;
create trigger payments_updated_at before update on public.payments
  for each row execute function public.t3_set_updated_at();

-- ── webhook_events (idempotency ledger) ─────────────────────────────────────
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'razorpay',
  event_id text not null,
  event_type text not null,
  payload jsonb,
  processed_at timestamptz not null default now(),
  unique (provider, event_id)
);
alter table public.webhook_events enable row level security;
drop policy if exists "webhook_events_admin_select" on public.webhook_events;
create policy "webhook_events_admin_select" on public.webhook_events for select to authenticated using (public.t3_is_admin());

-- ── audit_logs ──────────────────────────────────────────────────────────────
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text not null,
  entity text,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);
alter table public.audit_logs enable row level security;
drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select" on public.audit_logs for select to authenticated using (public.t3_is_admin());

-- ── bookings/idempotency for public form submissions ───────────────────────
create table if not exists public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  form_type text not null,
  dedupe_key text not null,
  payload_hash text not null,
  created_at timestamptz not null default now(),
  unique (form_type, dedupe_key)
);
alter table public.form_submissions enable row level security;

-- ── grants: authenticated/anon access gated by RLS; service_role bypasses RLS
grant usage on schema public to anon, authenticated, service_role;
grant select on public.membership_plans, public.offers, public.programmes, public.trainers,
  public.gallery_media, public.site_settings to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant select on public.profiles, public.memberships, public.payments to authenticated;
grant update on public.profiles to authenticated;

-- ── helpful views ───────────────────────────────────────────────────────────
create or replace view public.public_membership_plans as
  select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features,
         pt_included, seats_total, seats_sold, valid_from, valid_to, auto_renew, terms_status, sort_order
  from public.membership_plans
  where active = true and terms_status = 'VERIFIED';
grant select on public.public_membership_plans to anon, authenticated;
