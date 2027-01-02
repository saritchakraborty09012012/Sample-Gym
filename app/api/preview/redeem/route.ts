import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isPlausibleInvitationToken, isPreviewWallEnabled } from '@/lib/preview-access';
import {
  createPreviewSession,
  PREVIEW_COOKIE_NAME,
  previewSessionCookieOptions,
  PREVIEW_SESSION_TTL_SECONDS,
} from '@/lib/preview-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = 'no-store, no-cache, must-revalidate, private';
const NOINDEX = 'noindex, nofollow, noarchive, nosnippet';

function json(data: unknown, status: number): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': NO_STORE, 'X-Robots-Tag': NOINDEX },
  });
}

function text(data: string, status: number): NextResponse {
  return new NextResponse(data, {
    status,
    headers: {
      'Cache-Control': NO_STORE,
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': NOINDEX,
    },
  });
}

/** Same-origin browser check. Non-browser callers without Origin still need the high-entropy token. */
function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;

  const origin = request.headers.get('origin');
  if (!origin) return true;

  try {
    const originHost = new URL(origin).host;
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const requestHost = forwardedHost || request.headers.get('host') || request.nextUrl.host;
    return originHost === requestHost || originHost === request.nextUrl.host;
  } catch {
    return false;
  }
}

function retryLanding(request: NextRequest, token: string, status: 'invalid' | 'unavailable'): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = `/preview/${token}`;
  url.search = `?status=${status}`;
  const response = NextResponse.redirect(url, 303);
  response.headers.set('Cache-Control', NO_STORE);
  response.headers.set('X-Robots-Tag', NOINDEX);
  return response;
}

export async function POST(request: NextRequest) {
  if (!isPreviewWallEnabled()) {
    return json({ ok: false, error: 'Not found.' }, 404);
  }

  const wantsJson = (request.headers.get('content-type') || '').toLowerCase().includes('application/json');
  if (!isSameOrigin(request)) {
    return wantsJson ? json({ ok: false, error: 'Invalid request origin.' }, 403) : text('Invalid request origin.', 403);
  }

  let token: unknown;
  if (wantsJson) {
    try {
      const body = (await request.json()) as { token?: unknown } | null;
      token = body && typeof body === 'object' ? body.token : undefined;
    } catch {
      return json({ ok: false, error: 'Invalid request.' }, 400);
    }
  } else {
    try {
      const form = await request.formData();
      token = form.get('token');
    } catch {
      return text('Invalid request.', 400);
    }
  }

  const invitationToken = isPlausibleInvitationToken(token) ? token : null;
  const retryToken = invitationToken;

  function failure(status: number, kind: 'invalid' | 'unavailable' | 'bad_request', message: string): NextResponse {
    if (wantsJson) return json({ ok: false, error: message }, status);
    if (retryToken && (kind === 'invalid' || kind === 'unavailable')) {
      return retryLanding(request, retryToken, kind);
    }
    return text(message, status);
  }

  const invalidMessage = 'This invitation is invalid, expired, or has already been used. Please ask for a fresh link.';
  const unavailableMessage = 'Preview access is temporarily unavailable. Please try again in a moment.';

  if (!invitationToken) return failure(410, 'invalid', invalidMessage);

  // Create the signed session before consuming the invitation, so a misconfigured server never burns a link.
  let session: string;
  try {
    session = createPreviewSession();
  } catch (error) {
    console.error('[preview] session signing is not configured:', error instanceof Error ? error.message : 'unknown error');
    return failure(503, 'unavailable', unavailableMessage);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('[preview] Supabase public configuration is missing.');
    return failure(503, 'unavailable', unavailableMessage);
  }

  // The database only ever receives SHA-256(token); the raw token stays in the URL/request body.
  const tokenHash = createHash('sha256').update(invitationToken, 'utf8').digest('hex');

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.rpc('redeem_preview_invite', { p_token_hash: tokenHash });
    if (error) {
      console.error('[preview] redeem RPC failed:', error.message);
      return failure(503, 'unavailable', unavailableMessage);
    }
    if (data !== true) return failure(410, 'invalid', invalidMessage);
  } catch (error) {
    console.error('[preview] redeem request failed:', error instanceof Error ? error.message : 'unknown error');
    return failure(503, 'unavailable', unavailableMessage);
  }

  // Redemption won. Deliver the 4-hour browser session, or redirect a no-JS form submission to the site.
  let response: NextResponse;
  if (wantsJson) {
    response = json({ ok: true, expiresInSeconds: PREVIEW_SESSION_TTL_SECONDS }, 200);
  } else {
    const destination = request.nextUrl.clone();
    destination.pathname = '/';
    destination.search = '';
    response = NextResponse.redirect(destination, 303);
    response.headers.set('Cache-Control', NO_STORE);
    response.headers.set('X-Robots-Tag', NOINDEX);
  }
  response.cookies.set(
    PREVIEW_COOKIE_NAME,
    session,
    previewSessionCookieOptions(process.env.NODE_ENV === 'production'),
  );
  return response;
}