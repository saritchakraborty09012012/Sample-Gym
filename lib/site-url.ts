/**
 * Canonical site origin (no trailing slash) used for metadataBase, Open Graph,
 * canonical links, JSON-LD, sitemap.xml, robots.txt and the reset-email fallback.
 *
 * Resolution order:
 *  1. NEXT_PUBLIC_SITE_URL when it is a real (non-localhost) URL.
 *  2. On Vercel: the project's production domain (VERCEL_PROJECT_PRODUCTION_URL),
 *     then the deployment URL (VERCEL_URL). Both are Vercel system env vars, so
 *     the live site never advertises localhost even if no env var was added.
 *  3. http://localhost:3000 for local development.
 *
 * A localhost value in NEXT_PUBLIC_SITE_URL is ignored on Vercel, so copying
 * `.env.local` values into the hosting dashboard cannot leak localhost into
 * canonical URLs there. Locally, `.env.local` keeps http://localhost:3000.
 */
const LOCAL_FALLBACK = 'http://localhost:3000';

function clean(value: string | undefined): string {
  return (value || '').trim().replace(/\/+$/, '');
}

function isLocalHost(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url);
}

export function resolveSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = clean(env.NEXT_PUBLIC_SITE_URL);
  const onVercel = Boolean(env.VERCEL);
  if (!onVercel) return explicit || LOCAL_FALLBACK;

  // A confidential branch preview must canonicalize to its own deployment, never the live gym domain.
  if (env.PREVIEW_MODE === '1') {
    const previewHost = clean(env.VERCEL_URL || env.VERCEL_BRANCH_URL);
    if (previewHost) return previewHost.startsWith('http') ? previewHost : `https://${previewHost}`;
  }

  if (explicit && !isLocalHost(explicit)) return explicit;
  const vercelHost = clean(env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL);
  if (vercelHost) return `https://${vercelHost.replace(/^https?:\/\//i, '')}`;
  return explicit || LOCAL_FALLBACK;
}

export const SITE_URL = resolveSiteUrl();
