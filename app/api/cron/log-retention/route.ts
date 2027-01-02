import crypto from 'node:crypto';
import { json } from '@/lib/http';
import { LOG_RETENTION_DAYS, purgeExpiredLogs } from '@/lib/retention';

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
 * GET /api/cron/log-retention - D-067 log retention.
 * Vercel Cron sends GET with the CRON_SECRET bearer. Deletes rows older than 7 days from the log
 * tables (mechanic_findings, mechanic_logs, mechanic_runs, guide_logs, audit_logs, webhook_events).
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
    const result = await purgeExpiredLogs();
    return json({ ok: true, ...result, retention_days: LOG_RETENTION_DAYS });
  } catch (err) {
    console.error('[api/cron/log-retention]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'Log retention run failed.' }, 500);
  }
}
