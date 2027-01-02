-- ============================================================================
-- 0009 - Profile photos, trainer logins + "add to admin", and public schedule
-- (publish_at) for plans & offers. Idempotent. Run with: npm run db:migrate
-- ============================================================================

-- ── profiles: optional profile photo + trainer role ─────────────────────────
alter table public.profiles add column if not exists photo_url text;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('member', 'admin', 'trainer'));

-- ── account_registry: trainer-only accounts + optional photo for invites ────
alter table public.account_registry add column if not exists photo_url text;

alter table public.account_registry drop constraint if exists account_registry_kind_check;
alter table public.account_registry
  add constraint account_registry_kind_check check (kind in ('admin', 'member', 'trainer'));

-- ── trainers: login link (email + auth user) ────────────────────────────────
alter table public.trainers add column if not exists email text;
alter table public.trainers add column if not exists user_id uuid references auth.users(id) on delete set null;

create unique index if not exists trainers_email_lower_unique
  on public.trainers (lower(email)) where email is not null;
create unique index if not exists trainers_user_id_unique
  on public.trainers (user_id) where user_id is not null;

-- ── plans / offers: scheduled public release time ───────────────────────────
-- Public visibility = active (Public switch ON) + verified terms + existing
-- validity window + (publish_at is null or publish_at <= now()).
-- (Site updates already have starts_at / ends_at, which act as their publish
--  and expiry schedule, so no extra column is needed for updates.)
alter table public.membership_plans add column if not exists publish_at timestamptz;
alter table public.offers add column if not exists publish_at timestamptz;
