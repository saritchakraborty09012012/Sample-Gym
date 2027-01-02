-- 0011 - Let the local invitation issuer (server-only service_role key) insert into preview_invites.
-- The original 0010 migration revoked table access from anon/authenticated but did not grant
-- DML to service_role on projects where public-schema default privileges do not cover new tables.
-- RLS stays enabled; anon/authenticated still have no direct table access.

grant select, insert, update, delete on table public.preview_invites to service_role;