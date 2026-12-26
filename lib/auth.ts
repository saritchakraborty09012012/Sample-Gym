import { createClient } from '@supabase/supabase-js';
import { getSql } from './db';

export type AuthUser = {
  id: string;
  email: string | null;
  role: 'member' | 'admin';
  full_name: string | null;
  phone: string | null;
};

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
  const rows = await sql<{ role: string; full_name: string | null; phone: string | null; email: string | null }[]>`
    select role, full_name, phone, email from public.profiles where id = ${data.user.id} limit 1
  `;
  const profile = rows[0];
  return {
    id: data.user.id,
    email: data.user.email ?? profile?.email ?? null,
    role: profile?.role === 'admin' ? 'admin' : 'member',
    full_name: profile?.full_name ?? null,
    phone: profile?.phone ?? null,
  };
}

export async function requireAdmin(req: Request): Promise<AuthUser | null> {
  const gate = await adminGate(req);
  return gate.ok ? gate.user : null;
}

export type AdminGate =
  | { ok: true; user: AuthUser }
  | { ok: false; status: 401 | 403; error: string };

/** Distinguishes anonymous/invalid tokens (401) from signed-in non-admins (403). */
export async function adminGate(req: Request): Promise<AdminGate> {
  let user: AuthUser | null = null;
  try {
    user = await getUserFromRequest(req);
  } catch {
    user = null;
  }
  if (!user) return { ok: false, status: 401, error: 'Sign in required' };
  if (user.role !== 'admin') return { ok: false, status: 403, error: 'Admin access required' };
  return { ok: true, user };
}

export async function requireUser(req: Request): Promise<AuthUser | null> {
  try {
    return await getUserFromRequest(req);
  } catch {
    return null;
  }
}
