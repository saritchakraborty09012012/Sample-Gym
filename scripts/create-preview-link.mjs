import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './lib/env.mjs';

loadEnv();

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseUrl = (argValue('base-url') || process.env.PREVIEW_PUBLIC_URL || '').replace(/\/+$/, '');
const expiresInHours = Number(argValue('expires-in-hours') || 24);
const name = argValue('name') || 'invitation';

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.');
  process.exit(1);
}
if (!baseUrl) {
  console.error('Pass --base-url=https://your-preview.vercel.app (or set PREVIEW_PUBLIC_URL).');
  process.exit(1);
}
try {
  const parsed = new URL(baseUrl);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.search || parsed.hash) throw new Error('bad url');
  if (parsed.pathname !== '/' && parsed.pathname !== '') throw new Error('base url must not contain a path');
} catch {
  console.error('--base-url must be a bare http(s) origin, for example https://club-t3-preview.vercel.app');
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
const { data, error } = await supabase
  .from('preview_invites')
  .insert({ token_hash: tokenHash, expires_at: expiresAt })
  .select('id')
  .single();

if (error) {
  console.error('Could not create preview invitation:', error.message);
  process.exit(1);
}

console.log(`\n[${name}] single-use preview invitation`);
console.log(`Link:    ${baseUrl}/preview/${token}`);
console.log(`Expires: ${expiresAt}`);
console.log(`Invite:  ${data.id}`);
console.log('Send it privately. Viewing the page does not consume it; pressing "Open private preview" does.\n');