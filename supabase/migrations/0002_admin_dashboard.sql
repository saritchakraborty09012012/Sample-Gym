-- ============================================================================
-- 0002 — Admin dashboard: granular admin permissions + site updates (D-032)
-- Idempotent. Apply with: npm run db:migrate
-- ============================================================================

-- ── admin_permissions (per-admin allow-list; super admins bypass checks) ────
create table if not exists public.admin_permissions (
  admin_id uuid primary key references public.profiles(id) on delete cascade,
  is_super_admin boolean not null default false,
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_permissions_is_array check (jsonb_typeof(permissions) = 'array')
);
alter table public.admin_permissions enable row level security;
-- Deliberately no RLS policies: only the server (direct Postgres connection) and
-- service_role may read or write this table. anon/authenticated get nothing.
grant select, insert, update, delete on public.admin_permissions to service_role;

drop trigger if exists admin_permissions_updated_at on public.admin_permissions;
create trigger admin_permissions_updated_at before update on public.admin_permissions
  for each row execute function public.t3_set_updated_at();

-- Existing admins (created before this migration) become super admins so the
-- gym owner is never locked out after the dashboard upgrade.
insert into public.admin_permissions (admin_id, is_super_admin, permissions)
select id, true, '[]'::jsonb
from public.profiles
where role = 'admin'
on conflict (admin_id) do nothing;

-- ── site_updates (announcements shown as popup / banner / updates page) ─────
create table if not exists public.site_updates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  image_url text,
  link_url text,
  link_label text,
  display_mode text not null default 'popup' check (display_mode in ('popup','banner','both','page')),
  active boolean not null default false,
  pinned boolean not null default false,
  priority integer not null default 0,
  dismissible boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_updates_window check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create index if not exists site_updates_public_idx on public.site_updates (active, starts_at, ends_at);
create index if not exists site_updates_order_idx on public.site_updates (pinned desc, priority desc, created_at desc);

alter table public.site_updates enable row level security;
drop policy if exists "updates_public_active" on public.site_updates;
create policy "updates_public_active" on public.site_updates
  for select to anon, authenticated using (
    active = true
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  );
grant select on public.site_updates to anon, authenticated;
grant select, insert, update, delete on public.site_updates to service_role;

drop trigger if exists site_updates_updated_at on public.site_updates;
create trigger site_updates_updated_at before update on public.site_updates
  for each row execute function public.t3_set_updated_at();

-- ── storage bucket for admin image uploads (updates / gallery / trainers) ──
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'site-media',
      'site-media',
      true,
      5242880,
      array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    )
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;
