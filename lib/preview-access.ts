/**
 * Pure helpers shared by the access-wall proxy, routes, tests and invitation landing page.
 * Keep this file free of Node-only imports so it can also be used from client-safe code.
 */

export const PREVIEW_MODE_VALUE = '1';
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

/**
 * External callers that cannot hold a browser preview cookie:
 * - Razorpay signs and verifies its own webhook payload.
 * - Vercel Cron sends the CRON_SECRET bearer token.
 * These endpoints keep their existing authentication and behaviour behind the wall.
 */
const MACHINE_ENDPOINTS = new Set([
  '/api/payments/webhook',
  '/api/cron/mechanic',
  '/api/cron/log-retention',
]);

export function isPreviewWallEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PREVIEW_MODE === PREVIEW_MODE_VALUE;
}

export function isPlausibleInvitationToken(token: unknown): token is string {
  return typeof token === 'string' && INVITATION_TOKEN_PATTERN.test(token);
}

export function normalizePathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

/** Returns the token only for the exact invitation landing path, otherwise null. */
export function invitationTokenFromPath(pathname: string): string | null {
  const match = /^\/preview\/([A-Za-z0-9_-]{32,128})\/?$/.exec(pathname);
  return match ? match[1] : null;
}

export function isMachineEndpoint(pathname: string): boolean {
  return MACHINE_ENDPOINTS.has(normalizePathname(pathname));
}
