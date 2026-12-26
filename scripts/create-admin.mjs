import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './lib/env.mjs';

loadEnv();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const fullName = process.env.ADMIN_NAME || 'Club T3 Admin';
if (!url || !serviceKey) throw new Error('Supabase env missing');
if (!email || !password) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required');

const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function findUserByEmail(target) {
  let page = 1;
  while (page <= 20) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => (u.email || '').toLowerCase() === target.toLowerCase());
    if (found) return found;
    if (data.users.length < 200) return null;
    page += 1;
  }
  return null;
}

const existing = await findUserByEmail(email);
let user = existing;
if (!user) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName }
  });
  if (error) throw error;
  user = data.user;
  console.log('Created admin auth user', user.id);
} else {
  const { error } = await supabase.auth.admin.updateUserById(user.id, {
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName }
  });
  if (error) throw error;
  console.log('Updated existing admin auth user', user.id);
}

const { error: profileError } = await supabase.from('profiles').upsert(
  { id: user.id, email, full_name: fullName, role: 'admin' },
  { onConflict: 'id' }
);
if (profileError) throw profileError;
console.log('Admin profile role=admin ensured. Password was read from ADMIN_PASSWORD and not printed.');

// D-032: every admin needs a permission row; bootstrap accounts are super admins.
const { error: permError } = await supabase.from('admin_permissions').upsert(
  { admin_id: user.id, is_super_admin: true, permissions: [] },
  { onConflict: 'admin_id' }
);
if (permError) throw permError;
console.log('Super-admin permission row ensured (full access).');
