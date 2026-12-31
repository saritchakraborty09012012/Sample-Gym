import crypto from 'node:crypto';
import { json } from '@/lib/http';
import { runMechanic } from '@/lib/mechanic/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;
  return safeEqual(match[1], secret);
}

/**
 * GET /api/cron/mechanic — daily Mechanic Agent run (Vercel Cron sends GET with the CRON_SECRET bearer).
 * Rejects every request without the exact configured secret; never exposes results publicly.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) {
    return json({ ok: false, error: 'Cron is not configured.' }, 503);
  }
  if (!authorized(req)) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  try {
    const result = await runMechanic({ trigger: 'scheduled', actorEmail: 'cron' });
    return json({
      ok: true,
      persisted: result.persisted,
      status: result.run.status,
      headline: result.run.headline,
      checks_run: result.run.checks_run,
      ok_count: result.run.ok_count,
      fixed_count: result.run.fixed_count,
      unresolved_count: result.run.unresolved_count,
    });
  } catch (err) {
    console.error('[api/cron/mechanic]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'Mechanic run failed.' }, 500);
  }
}
