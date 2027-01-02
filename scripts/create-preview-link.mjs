import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './lib/env.mjs';

loadEnv();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publicUrl = process.env.PREVIEW_PUBLIC_URL?.replace(/\/+$/, '');
const hoursArg = process.argv.find((arg) => arg.startsWith('--expires-in-hours='));
const expiresInHours = hoursArg ? Number(hoursArg.split('=')[1]) : 72;

if (!supabaseUrl || !serviceRoleKey || !publicUrl) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and PREVIEW_PUBLIC_URL in .env.local.');
  process.exit(1);
}
if (!Number.isFinite(expiresInHours) || expiresInHours < 1 || expiresInHours > 720) {
  console.error('--expires-in-hours must be between 1 and 720.');
  process.exit(1);
}

const token = randomBytes(32).toString('base64url');
const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString();

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { error } = await supabase.from('preview_invites').insert({
  token_hash: tokenHash,
  expires_at: expiresAt,
});

if (error) {
  console.error('Could not create preview invitation:', error.message);
  process.exit(1);
}

console.log('\nConfidential single-use preview link (copy and send privately):');
console.log(`${publicUrl}/preview/${token}`);
console.log(`Expires: ${expiresAt}`);
console.log('The invitation is consumed only after the recipient clicks VIEW WEBSITE.\n');
