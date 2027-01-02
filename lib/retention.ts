import { getSql } from './db';

/**
 * D-067: every log row is kept for 7 days and then deleted.
 * The retention cron runs daily (Vercel Cron -> /api/cron/log-retention); a row older than 7 days
 * is removed on the next run, so no log row lives longer than 7 days + one cron interval.
 */
export const LOG_RETENTION_DAYS = 7;

/** Log-type tables (all of them are operational logs, not membership / payment records). */
export const LOG_TABLES = [
  'mechanic_findings',
  'mechanic_logs',
  'mechanic_runs',
  'guide_logs',
  'audit_logs',
  'webhook_events',
] as const;

export type LogTable = (typeof LOG_TABLES)[number];

/** Rows strictly older than `days` days before `now` are deleted. */
export function logRetentionCutoff(now: Date, days: number = LOG_RETENTION_DAYS): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/** True when a row created at `createdAt` has completed its retention window (>= `days` days old). */
export function isLogExpired(createdAt: Date, now: Date, days: number = LOG_RETENTION_DAYS): boolean {
  return createdAt.getTime() < logRetentionCutoff(now, days).getTime();
}

export type LogPurgeResult = {
  cutoff: string;
  retention_days: number;
  deleted: Record<LogTable, number>;
  total: number;
};

/**
 * Delete every log row older than the retention window, in one transaction.
 * Child rows (mechanic_findings, mechanic_logs) are deleted before their parent mechanic_runs.
 * webhook_events has no created_at column - its timestamp is processed_at.
 */
export async function purgeExpiredLogs(now: Date = new Date()): Promise<LogPurgeResult> {
  const sql = getSql();
  const cutoff = logRetentionCutoff(now);
  const deleted = await sql.begin(async (tx) => {
    const findings = await tx`delete from public.mechanic_findings where created_at < ${cutoff} returning id`;
    const mechanicLogs = await tx`delete from public.mechanic_logs where created_at < ${cutoff} returning id`;
    const runs = await tx`delete from public.mechanic_runs where created_at < ${cutoff} returning id`;
    const guide = await tx`delete from public.guide_logs where created_at < ${cutoff} returning id`;
    const audit = await tx`delete from public.audit_logs where created_at < ${cutoff} returning id`;
    const webhooks = await tx`delete from public.webhook_events where processed_at < ${cutoff} returning id`;
    return {
      mechanic_findings: findings.length,
      mechanic_logs: mechanicLogs.length,
      mechanic_runs: runs.length,
      guide_logs: guide.length,
      audit_logs: audit.length,
      webhook_events: webhooks.length,
    } satisfies Record<LogTable, number>;
  });
  const total = Object.values(deleted).reduce((sum, n) => sum + n, 0);
  return { cutoff: cutoff.toISOString(), retention_days: LOG_RETENTION_DAYS, deleted, total };
}
