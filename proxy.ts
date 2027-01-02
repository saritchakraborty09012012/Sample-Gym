import { NextRequest, NextResponse } from 'next/server';
import {
  invitationTokenFromPath,
  isMachineEndpoint,
  isPreviewWallEnabled,
  normalizePathname,
} from '@/lib/preview-access';
import { renderAccessWallPage } from '@/lib/preview-html';
import { isValidPreviewSession, PREVIEW_COOKIE_NAME } from '@/lib/preview-session';

const NO_STORE = 'no-store, no-cache, must-revalidate, private';
const NOINDEX = 'noindex, nofollow, noarchive, nosnippet';

function passWithNoindex(): NextResponse {
  const response = NextResponse.next();
  response.headers.set('X-Robots-Tag', NOINDEX);
  return response;
}

function wantsHtml(request: NextRequest): boolean {
  const destination = request.headers.get('sec-fetch-dest');
  if (destination) return destination === 'document';
  return !request.headers.get('rsc') && (request.headers.get('accept') || '').includes('text/html');
}

function methodNotAllowed(allow: string): NextResponse {
  return new NextResponse('Method not allowed.', {
    status: 405,
    headers: {
      Allow: allow,
      'Cache-Control': NO_STORE,
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': NOINDEX,
    },
  });
}

function blocked(request: NextRequest): NextResponse {
  if (wantsHtml(request)) {
    return new NextResponse(renderAccessWallPage(), {
      status: 401,
      headers: {
        'Cache-Control': NO_STORE,
        'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': NOINDEX,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'",
      },
    });
  }

  return new NextResponse(JSON.stringify({ ok: false, error: 'Preview access required. Open your invitation link.' }), {
    status: 401,
    headers: {
      'Cache-Control': NO_STORE,
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': NOINDEX,
    },
  });
}

export function proxy(request: NextRequest) {
  // Production and every non-preview environment stay completely untouched.
  if (!isPreviewWallEnabled()) return NextResponse.next();

  const { pathname } = request.nextUrl;

  // 1. Invitation landing page: viewable (GET/HEAD) without consuming the link.
  if (invitationTokenFromPath(pathname) !== null) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
    return passWithNoindex();
  }

  // 2. The redeem endpoint is public only for POST; the token + database check authorise it.
  if (normalizePathname(pathname) === '/api/preview/redeem') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    return passWithNoindex();
  }

  // 3. Existing machine-to-machine endpoints authenticate themselves and cannot carry a browser cookie.
  if (isMachineEndpoint(pathname)) return passWithNoindex();

  // 4. Everything else needs a valid signed preview session.
  let allowed = false;
  try {
    allowed = isValidPreviewSession(request.cookies.get(PREVIEW_COOKIE_NAME)?.value);
  } catch {
    // Missing or weak PREVIEW_SESSION_SECRET must fail closed.
    allowed = false;
  }
  if (allowed) return passWithNoindex();

  return blocked(request);
}

export const config = {
  // _next/static and _next/image stay on Next's normal immutable-asset path.
  // Pages, API routes, public images/models and everything else pass through the wall.
  matcher: ['/((?!_next/static|_next/image).*)'],
};