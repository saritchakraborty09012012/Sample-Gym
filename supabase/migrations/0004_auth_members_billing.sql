-- ============================================================================
-- Club T3 GYM — D-044: account registry (admin / member sign-up), profile DOB,
-- 30-day member restore window, plan change requests and offline payment records.
-- Idempotent. Run with: npm run db:migrate (also paste-ready for the Supabase SQL editor).
-- ============================================================================

-- ── profiles: DOB + soft-delete (30-day restore window) ─────────────────────
alter table public.profiles add column if not exists date_of_birth date;
alter table public.profiles add column if not exists deleted_at timestamptz;
alter table public.profiles add column if not exists removed_by_email text;
alter table public.profiles add column if not exists restore_until timestamptz;

-- Members can only edit their own profile through the app API (server-side).
-- Close the old self-update RLS path so a signed-in member cannot change role / deleted_at with the anon key.
drop policy if exists "profiles_update_own" on public.profiles;
revoke update on public.profiles from authenticated;
revoke insert, update, delete on public.profiles from anon;

-- ── memberships: requested plan (change / renewal request awaiting payment) ──
alter table public.memberships add column if not exists requested_plan_id uuid references public.membership_plans(id) on delete set null;
alter table public.memberships add column if not exists requested_at timestamptz;

-- ── payments: offline records + mode of payment + audit of who recorded it ──
alter table public.payments drop constraint if exists payments_gateway_check;
alter table public.payments
  add constraint payments_gateway_check check (gateway in ('razorpay', 'mock', 'offline'));

alter table public.payments add column if not exists payment_mode text;
alter table public.payments add column if not exists paid_at timestamptz;
alter table public.payments add column if not exists recorded_by uuid;
alter table public.payments add column if not exists recorded_by_email text;
alter table public.payments add column if not exists reference_note text;

alter table public.payments drop constraint if exists payments_payment_mode_check;
alter table public.payments
  add constraint payments_payment_mode_check
  check (payment_mode is null or payment_mode in ('cash', 'upi', 'card', 'netbanking', 'cheque', 'other'));

update public.payments set paid_at = coalesce(verified_at, created_at) where paid_at is null;

-- ── account_registry: the single allow-list of staff + member emails ────────
-- Admin sign-up and member sign-up both verify the email against this table first.
-- kind = 'admin'  -> staff account (permissions copied to admin_permissions on claim)
-- kind = 'member' -> gym member account
-- status: pending (email added, person has not created a password yet),
--         active  (claimed; user_id is the Supabase Auth user),
--         removed (member soft-deleted; restorable until restore_until, purged after)
create table if not exists public.account_registry (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  kind text not null check (kind in ('admin', 'member')),
  full_name text,
  phone text,
  date_of_birth date,
  is_super_admin boolean not null default false,
  permissions jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'active', 'removed')),
  user_id uuid unique references auth.users(id) on delete set null,
  added_by uuid,
  added_by_email text,
  claimed_at timestamptz,
  removed_at timestamptz,
  removed_by uuid,
  removed_by_email text,
  restore_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists account_registry_kind_idx on public.account_registry (kind, status);
create index if not exists account_registry_restore_idx on public.account_registry (status, restore_until);

alter table public.account_registry enable row level security;
drop policy if exists "account_registry_admin_all" on public.account_registry;
create policy "account_registry_admin_all" on public.account_registry
  for all to authenticated using (public.t3_is_admin()) with check (public.t3_is_admin());
revoke all on public.account_registry from anon, authenticated;
grant select on public.account_registry to authenticated;
grant select, insert, update, delete on public.account_registry to service_role;

drop trigger if exists account_registry_updated_at on public.account_registry;
create trigger account_registry_updated_at before update on public.account_registry
  for each row execute function public.t3_set_updated_at();

-- Backfill every existing auth-linked profile so the registry is the single source of truth.
insert into public.account_registry (email, kind, full_name, phone, date_of_birth, is_super_admin, permissions, status, user_id, claimed_at, created_at)
select lower(p.email),
       case when p.role = 'admin' then 'admin' else 'member' end,
       p.full_name,
       p.phone,
       p.date_of_birth,
       coalesce(ap.is_super_admin, false),
       coalesce(ap.permissions, '[]'::jsonb),
       'active',
       p.id,
       p.created_at,
       p.created_at
from public.profiles p
left join public.admin_permissions ap on ap.admin_id = p.id
where p.email is not null
  and p.deleted_at is null
on conflict (email) do nothing;

-- ── purge removed members once their 30-day restore window has passed ───────
-- Deletes the member's memberships + auth user (cascades profile, identities, sessions)
-- and the registry row. Payments stay as anonymous financial ledger rows (their
-- user_id / membership_id become null via the existing ON DELETE SET NULL rules).
create or replace function public.t3_purge_removed_accounts()
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select id, user_id, email
    from public.account_registry
    where status = 'removed'
      and restore_until is not null
      and restore_until < now()
  loop
    if r.user_id is not null then
      delete from public.memberships where user_id = r.user_id;
      delete from auth.users where id = r.user_id;
    end if;
    delete from public.account_registry where id = r.id;
    insert into public.audit_logs (actor_email, action, entity, entity_id, details)
    values ('system:purge', 'member.purged', 'account_registry', r.id::text,
            jsonb_build_object('email', r.email, 'reason', 'restore window expired'));
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.t3_purge_removed_accounts() from public, anon, authenticated;
grant execute on function public.t3_purge_removed_accounts() to service_role;

-- Hourly purge when pg_cron is available on the project; the API also runs the
-- same function lazily before member/sign-up/admin lookups so the window is enforced either way.
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron not available: %', sqlerrm;
  end;
  begin
    perform cron.schedule('t3-purge-removed-accounts', '17 * * * *', 'select public.t3_purge_removed_accounts();');
  exception when others then
    raise notice 'pg_cron schedule skipped: %', sqlerrm;
  end;
end;
$$;
