import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cached: SupabaseClient | null = null;

function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

/** Browser Supabase client for password sign-in only (the admin panel stores its own session; see lib/admin-session). */
export function getBrowserSupabase(): SupabaseClient | null {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  if (!cached) {
    cached = createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return cached;
}

/**
 * Best-effort server-side revocation of one signed-out session's refresh token.
 *
 * Uses a throwaway client so it can never act on (or revoke) a newer sign-in that shares the cached client,
 * and scope "local" so only the session being signed out is ended — other devices stay signed in.
 * Callers clear local storage first, so a network failure never blocks sign-out.
 */
export async function revokeBrowserSession(accessToken: string, refreshToken: string): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg || !accessToken) return;
  try {
    const client = createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    if (refreshToken) {
      // setSession validates the pair and transparently refreshes an expired access token first.
      await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    }
    await client.auth.signOut({ scope: 'local' });
  } catch {
    /* best-effort: local credentials are already gone */
  }
}
