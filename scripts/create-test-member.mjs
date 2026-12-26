import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './lib/env.mjs';

loadEnv();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.TEST_MEMBER_EMAIL;
const password = process.env.TEST_MEMBER_PASSWORD;
const fullName = process.env.TEST_MEMBER_NAME || 'QA Test Member';
const phone = process.env.TEST_MEMBER_PHONE || '9000000001';
if (!url || !serviceKey) throw new Error('Supabase env missing');
if (!email || !password) throw new Error('TEST_MEMBER_EMAIL/PASSWORD required for QA account');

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

let user = await findUserByEmail(email);
if (!user) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    phone_confirm: true,
    email_confirm: true,
    phone,
    user_metadata: { full_name: fullName }
  });
  if (error) throw error;
  user = data.user;
  console.log('Created QA member auth user', user.id);
} else {
  const { error } = await supabase.auth.admin.updateUserById(user.id, {
    password,
    email_confirm: true,
    phone_confirm: true,
    user_metadata: { full_name: fullName }
  });
  if (error) throw error;
  console.log('Updated QA member auth user', user.id);
}
const { error: profileError } = await supabase.from('profiles').upsert(
  { id: user.id, email, full_name: fullName, phone, role: 'member' },
  { onConflict: 'id' }
);
if (profileError) throw profileError;
console.log('QA member profile ensured (role=member). Credentials live only in .env.local and are not printed.');
