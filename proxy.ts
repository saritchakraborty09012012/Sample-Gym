import { NextRequest, NextResponse } from 'next/server';
import { isValidPreviewSession, PREVIEW_COOKIE_NAME } from '@/lib/preview-session';

const STATIC_PREFIXES = [
  '/_next/',
  '/images/',
  '/models/',
  '/draco/',
  '/textures/',
  '/fonts/',
  '/audio/',
  '/video/',
];

function isPublicAsset(pathname: string): boolean {
  return (
    STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.svg' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/manifest.webmanifest'
  );
}

function isInvitationPage(pathname: string): boolean {
  const parts = pathname.split('/').filter(Boolean);
  return parts.length === 2 && parts[0] === 'preview';
}

export function proxy(request: NextRequest) {
  if (process.env.PREVIEW_MODE !== '1') return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (
    isPublicAsset(pathname) ||
    isInvitationPage(pathname) ||
    pathname === '/api/preview/redeem' ||
    (pathname === '/api/guide/chat' && request.method === 'POST')
  ) {
    return NextResponse.next();
  }

  // Scheduled GET endpoints can mutate data too, so never expose cron jobs on a preview deployment.
  if (pathname.startsWith('/api/cron/')) {
    return new NextResponse('Scheduled jobs are disabled in confidential previews.', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // The preview is read-only: prevent forms, checkout, account changes, server actions,
  // webhooks and other mutations from touching the live gym backend.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    return new NextResponse('This confidential preview is read-only.', {
      status: 405,
      headers: { 'Cache-Control': 'no-store', Allow: 'GET, HEAD, OPTIONS' },
    });
  }

  try {
    const session = request.cookies.get(PREVIEW_COOKIE_NAME)?.value;
    if (isValidPreviewSession(session)) {
      return NextResponse.next();
    }
  } catch {
    // Missing/weak session secret must fail closed.
  }

  return new NextResponse('This private preview link is required to view this website.', {
    status: 401,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
