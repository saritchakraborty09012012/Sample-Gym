import type { NextRequest } from 'next/server';
import { invitationTokenFromPath, isPreviewWallEnabled } from '@/lib/preview-access';
import { renderAccessWallPage, renderInvitationPage } from '@/lib/preview-html';

export const dynamic = 'force-dynamic';

const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  if (!isPreviewWallEnabled()) {
    return new Response('Not found.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const { token } = await context.params;
  if (invitationTokenFromPath(`/preview/${token}`) === null) {
    return new Response(renderAccessWallPage(), { status: 404, headers: HTML_HEADERS });
  }

  const status = request.nextUrl.searchParams.get('status');
  return new Response(renderInvitationPage(token, status), { status: 200, headers: HTML_HEADERS });
}