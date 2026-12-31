type Bucket = { count: number; resetAt: number };

declare global {
  // eslint-disable-next-line no-var
  var __t3_rate__: Map<string, Bucket> | undefined;
}

const buckets = globalThis.__t3_rate__ || (globalThis.__t3_rate__ = new Map<string, Bucket>());

/** Simple fixed-window in-memory limiter (per serverless instance). */
export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    return { ok: true, retryAfter: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfter: 0 };
}

export function clientIp(req: Request): string {
  // Prefer headers the hosting proxy sets itself and cannot be spoofed by the caller. On Vercel both
  // x-vercel-forwarded-for and x-real-ip are overwritten with the real client address; a raw
  // x-forwarded-for list can be prefixed by the client, so only its last (proxy-appended) hop is used.
  const vercel = req.headers.get('x-vercel-forwarded-for');
  if (vercel) return vercel.split(',')[0].trim();
  const real = req.headers.get('x-real-ip');
  if (real) return real.trim();
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return 'unknown';
}

export function limitedResponse(retryAfter: number) {
  return Response.json(
    { ok: false, error: 'Too many requests. Please wait a moment and try again.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } },
  );
}
