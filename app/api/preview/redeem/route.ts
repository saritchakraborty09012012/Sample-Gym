import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  createPreviewSession,
  PREVIEW_COOKIE_NAME,
  PREVIEW_SESSION_TTL_SECONDS,
} from '@/lib/preview-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (process.env.PREVIEW_MODE !== '1') {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  const origin = request.headers.get('origin');
  if (!origin || origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const token = body && typeof body === 'object' && 'token' in body
    ? (body as { token?: unknown }).token
    : undefined;
  if (typeof token !== 'string' || token.length < 32 || token.length > 256) {
    return NextResponse.json({ error: 'This invitation is invalid or has already been used.' }, { status: 410 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: 'Preview access is temporarily unavailable.' }, { status: 503 });
  }

  let session: string;
  try {
    session = createPreviewSession();
  } catch {
    return NextResponse.json({ error: 'Preview access is not configured.' }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
  const { data, error } = await supabase.rpc('redeem_preview_invite', { p_token_hash: tokenHash });

  if (error) {
    return NextResponse.json({ error: 'Preview access is temporarily unavailable.' }, { status: 503 });
  }
  if (data !== true) {
    return NextResponse.json({ error: 'This invitation has expired or has already been used.' }, { status: 410 });
  }

  const response = NextResponse.json({ ok: true });
  response.headers.set('Cache-Control', 'no-store');
  response.cookies.set({
    name: PREVIEW_COOKIE_NAME,
    value: session,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: PREVIEW_SESSION_TTL_SECONDS,
  });
  return response;
}
