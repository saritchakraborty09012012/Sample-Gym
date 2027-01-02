import { createClient } from '@supabase/supabase-js';
import { getSql } from './db';
import { normalizeEmail } from './account-rules';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  expandAdminPermissions,
  hasAdminPermission,
  type AdminAccess,
  type AdminPermission,
} from './admin-permissions';

export type AuthUser = {
  id: string;
  email: string | null;
  role: 'member' | 'admin';
  full_name: string | null;
  phone: string | null;
  /** D-061: optional profile photo shown in the account page and admin header. */
  photoUrl: string | null;
  /** D-061: registry kind of the account (admin / member / trainer). */
  accountKind: 'admin' | 'member' | 'trainer';
  /** D-061: true when this login is linked to a row in public.trainers. */
  isTrainer: boolean;
  /** D-044: soft-deleted member accounts (30-day restore window) are blocked until restored. */
  deleted: boolean;
  admin?: AdminAccess;
};

export type AdminUser = AuthUser & { role: 'admin'; admin: AdminAccess };

function supabaseAnon() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Verify a Supabase access token from the Authorization header (server only). */
export async function getUserFromRequest(req: Request): Promise<AuthUser | null> {
  const header = req.headers.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const client = supabaseAnon();
  if (!client) return null;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  const sql = getSql();
  const rows = await sql<
    {
      role: string;
      full_name: string | null;
      phone: string | null;
      email: string | null;
      photo_url: string | null;
      deleted: boolean;
      registry_id: string | null;
      registry_kind: string | null;
      registry_status: string | null;
      registry_user_id: string | null;
      registry_photo_url: string | null;
      trainer_id: string | null;
    }[]
  >`
    select p.role, p.full_name, p.phone, p.email, p.photo_url, (p.deleted_at is not null) as deleted,
           r.id as registry_id, r.kind as registry_kind, r.status as registry_status, r.user_id as registry_user_id,
           r.photo_url as registry_photo_url,
           (select t.id from public.trainers t
             where t.user_id = p.id or (t.user_id is null and lower(t.email) = lower(p.email))
             limit 1) as trainer_id
    from public.profiles p
    left join public.account_registry r on r.user_id = p.id
    where p.id = ${data.user.id} limit 1
  `;
  const profile = rows[0];
  // D-045 hardening: only accounts that were created through the gym's account registry (admin-added
  // email + sign-up) and are currently active may use the API. A stray Supabase auth user created by
  // hand in the dashboard gets no access.
  if (!profile || !profile.registry_id || profile.registry_status !== 'active' || profile.registry_user_id !== data.user.id) {
    return null;
  }
  const accountKind: AuthUser['accountKind'] =
    profile.registry_kind === 'admin' ? 'admin' : profile.registry_kind === 'trainer' ? 'trainer' : 'member';
  const base: AuthUser = {
    id: data.user.id,
    email: normalizeEmail(data.user.email ?? profile?.email ?? '') || null,
    role: profile?.role === 'admin' ? 'admin' : 'member',
    full_name: profile?.full_name ?? null,
    phone: profile?.phone ?? null,
    photoUrl: profile.photo_url || profile.registry_photo_url || null,
    accountKind,
    isTrainer: Boolean(profile.trainer_id),
    deleted: Boolean(profile?.deleted),
  };
  if (base.role !== 'admin' || base.deleted) return base;

  const permRows = await sql<{ is_super_admin: boolean; permissions: unknown }[]>`
    select is_super_admin, permissions from public.admin_permissions where admin_id = ${data.user.id} limit 1
  `;
  const perm = permRows[0];
  // A profile flagged role=admin without a permission row (e.g. promoted by hand in SQL)
  // gets the conservative default set; the migration backfills existing admins as super admins.
  base.admin = perm
    ? { is_super_admin: Boolean(perm.is_super_admin), permissions: expandAdminPermissions(perm.permissions) }
    : { is_super_admin: false, permissions: expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS) };
  return base;
}

export type AdminGate =
  | { ok: true; user: AdminUser }
  | { ok: false; status: 401 | 403 | 500; error: string };

/**
 * Distinguishes anonymous/invalid tokens (401) from signed-in non-admins (403).
 * Pass one or more permissions to also enforce the per-admin permission allow-list.
 */
export async function adminGate(req: Request, required?: AdminPermission | AdminPermission[]): Promise<AdminGate> {
  let user: AuthUser | null = null;
  try {
    user = await getUserFromRequest(req);
  } catch (err) {
    console.error('[auth] admin lookup failed:', err instanceof Error ? err.message : err);
    return { ok: false, status: 500, error: 'Could not verify admin access right now. Please try again.' };
  }
  if (!user) return { ok: false, status: 401, error: 'Sign in required' };
  if (user.deleted) return { ok: false, status: 403, error: 'This account has been removed.' };
  if (user.role !== 'admin' || !user.admin) return { ok: false, status: 403, error: 'Admin access required' };
  const admin = user.admin;
  const needed = Array.isArray(required) ? required : required ? [required] : [];
  for (const perm of needed) {
    if (!hasAdminPermission(admin, perm)) {
      return { ok: false, status: 403, error: 'Your admin account does not have permission for this action.' };
    }
  }
  return { ok: true, user: { ...user, role: 'admin', admin } };
}

export async function requireAdmin(req: Request, required?: AdminPermission | AdminPermission[]): Promise<AdminUser | null> {
  const gate = await adminGate(req, required);
  return gate.ok ? gate.user : null;
}

export async function requireUser(req: Request): Promise<AuthUser | null> {
  try {
    return await getUserFromRequest(req);
  } catch {
    return null;
  }
}
