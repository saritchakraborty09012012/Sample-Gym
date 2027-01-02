-- 0010 - Atomic, single-use confidential website preview invitations.
-- Raw invitation tokens are never stored. Only SHA-256 hashes are persisted.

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

create or replace function public.redeem_preview_invite(p_token_hash text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  redeemed_id uuid;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  update public.preview_invites
     set redeemed_at = now()
   where token_hash = p_token_hash
     and redeemed_at is null
     and expires_at > now()
  returning id into redeemed_id;

  return redeemed_id is not null;
end;
$$;

revoke all on function public.redeem_preview_invite(text) from public;
grant execute on function public.redeem_preview_invite(text) to anon, authenticated;
