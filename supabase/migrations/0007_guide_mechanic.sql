-- ============================================================================
-- 0007 - D-046: T3 AI Site Guide logs + admin-only Mechanic Agent
-- Server-only tables (RLS enabled, no anon/authenticated policies). The app
-- reaches them through the direct Postgres connection on the server only.
-- Idempotent. Apply with: npm run db:migrate
-- ============================================================================

-- Guide prompt/response observability. Prompts are PII-masked before insert.
create table if not exists public.guide_logs (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('guest', 'member', 'admin')),
  path text not null default '',
  question text not null default '',
  reply text not null default '',
  emotion text not null default 'idle',
  actions jsonb not null default '[]'::jsonb,
  model text not null default 'none',
  latency_ms integer not null default 0,
  cache_hit boolean not null default false,
  blocked boolean not null default false,
  fallback boolean not null default false,
  created_at timestamptz not null default now(),
  constraint guide_logs_actions_array check (jsonb_typeof(actions) = 'array')
);
create index if not exists guide_logs_created_at_idx on public.guide_logs (created_at desc);
alter table public.guide_logs enable row level security;
revoke all on public.guide_logs from anon, authenticated;
grant select, insert, update, delete on public.guide_logs to service_role;

-- Mechanic runs: one row per scheduled or manual health check.
create table if not exists public.mechanic_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('scheduled', 'manual')),
  actor_email text,
  status text not null check (status in ('healthy', 'fixed', 'attention', 'failed')),
  headline text not null,
  summary text not null default '',
  ai_summary text,
  checks_run integer not null default 0,
  ok_count integer not null default 0,
  fixed_count integer not null default 0,
  unresolved_count integer not null default 0,
  duration_ms integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists mechanic_runs_created_at_idx on public.mechanic_runs (created_at desc);
alter table public.mechanic_runs enable row level security;
revoke all on public.mechanic_runs from anon, authenticated;
grant select, insert, update, delete on public.mechanic_runs to service_role;

-- Mechanic findings: each checked area with plain-language explanation, impact and action taken.
create table if not exists public.mechanic_findings (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.mechanic_runs(id) on delete cascade,
  check_key text not null,
  category text not null,
  title text not null,
  severity text not null check (severity in ('info', 'warning', 'critical')),
  status text not null check (status in ('ok', 'fixed', 'unresolved')),
  summary text not null,
  impact text,
  action_taken text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists mechanic_findings_run_idx on public.mechanic_findings (run_id, created_at);
alter table public.mechanic_findings enable row level security;
revoke all on public.mechanic_findings from anon, authenticated;
grant select, insert, update, delete on public.mechanic_findings to service_role;

-- Mechanic tool/check log: every check, safe fix and AI summary attempt is recorded.
create table if not exists public.mechanic_logs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.mechanic_runs(id) on delete cascade,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  tool text not null,
  message text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists mechanic_logs_run_idx on public.mechanic_logs (run_id, created_at);
create index if not exists mechanic_logs_created_at_idx on public.mechanic_logs (created_at desc);
alter table public.mechanic_logs enable row level security;
revoke all on public.mechanic_logs from anon, authenticated;
grant select, insert, update, delete on public.mechanic_logs to service_role;
