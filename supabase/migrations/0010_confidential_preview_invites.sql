-- 0010 - Atomic, single-use confidential website preview invitations.
-- Raw invitation tokens are never stored. Only SHA-256 hashes are persisted.
-- The privileged implementation lives in a non-exposed schema; PostgREST exposes
-- only a SECURITY INVOKER wrapper in public.

create table if not exists public.preview_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz
);

create index if not exists preview_invites_expiry_idx
  on public.preview_invites (expires_at)
  where redeemed_at is null;

alter table public.preview_invites enable row level security;
revoke all on table public.preview_invites from anon, authenticated;

-- Keep the SECURITY DEFINER implementation out of Supabase's exposed API schemas.
create schema if not exists preview_private;
revoke all on schema preview_private from public;
grant usage on schema preview_private to anon, authenticated;

create or replace function preview_private.redeem_preview_invite(p_token_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  redeemed_id uuid;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  update public.preview_invites
     set redeemed_at = pg_catalog.now()
   where token_hash = p_token_hash
     and redeemed_at is null
     and expires_at > pg_catalog.now()
  returning id into redeemed_id;

  return redeemed_id is not null;
end;
$$;

revoke all on function preview_private.redeem_preview_invite(text) from public;
grant execute on function preview_private.redeem_preview_invite(text) to anon, authenticated;

-- Public RPC wrapper is SECURITY INVOKER; it only delegates to the non-exposed
-- function above. The raw invitation hash is high-entropy and never returned.
create or replace function public.redeem_preview_invite(p_token_hash text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select preview_private.redeem_preview_invite(p_token_hash);
$$;

revoke all on function public.redeem_preview_invite(text) from public;
grant execute on function public.redeem_preview_invite(text) to anon, authenticated;
