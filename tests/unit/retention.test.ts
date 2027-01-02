import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const purgeMock = vi.hoisted(() => ({
  calls: 0,
  fail: false,
  result: {
    cutoff: '2027-01-02T00:00:00.000Z',
    retention_days: 7,
    deleted: {
      mechanic_findings: 1,
      mechanic_logs: 2,
      mechanic_runs: 3,
      guide_logs: 4,
      audit_logs: 5,
      webhook_events: 6,
    },
    total: 21,
  },
}));

vi.mock('@/lib/retention', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/retention')>();
  return {
    ...actual,
    purgeExpiredLogs: async () => {
      purgeMock.calls += 1;
      if (purgeMock.fail) throw new Error('db down');
      return purgeMock.result;
    },
  };
});

import {
  LOG_RETENTION_DAYS,
  LOG_TABLES,
  isLogExpired,
  logRetentionCutoff,
} from '@/lib/retention';
import { GET as cronGet } from '@/app/api/cron/log-retention/route';

const ORIGINAL_CRON = process.env.CRON_SECRET;

describe('D-067 log retention helpers', () => {
  it('keeps every log row for exactly 7 days', () => {
    expect(LOG_RETENTION_DAYS).toBe(7);
    const now = new Date('2027-01-10T03:00:00.000Z');
    expect(logRetentionCutoff(now).toISOString()).toBe('2027-01-03T03:00:00.000Z');
    // Completes 7 days -> expired.
    expect(isLogExpired(new Date('2027-01-03T02:59:59.999Z'), now)).toBe(true);
    // Exactly 7 days old (not older) -> still kept until the next run.
    expect(isLogExpired(new Date('2027-01-03T03:00:00.000Z'), now)).toBe(false);
    expect(isLogExpired(new Date('2027-01-09T03:00:00.000Z'), now)).toBe(false);
  });

  it('covers every log table and no business table', () => {
    expect([...LOG_TABLES]).toEqual([
      'mechanic_findings',
      'mechanic_logs',
      'mechanic_runs',
      'guide_logs',
      'audit_logs',
      'webhook_events',
    ]);
    for (const business of ['payments', 'memberships', 'leads', 'enquiries', 'trials', 'account_registry']) {
      expect((LOG_TABLES as readonly string[]).includes(business)).toBe(false);
    }
  });
});

describe('D-067 log retention cron route', () => {
  beforeEach(() => {
    purgeMock.calls = 0;
    purgeMock.fail = false;
  });
  afterEach(() => {
    if (ORIGINAL_CRON === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = ORIGINAL_CRON;
  });

  it('returns 503 when CRON_SECRET is not configured and never purges', async () => {
    delete process.env.CRON_SECRET;
    const res = await cronGet(new Request('http://localhost/api/cron/log-retention'));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(purgeMock.calls).toBe(0);
  });

  it('returns 401 for missing or wrong bearer token and never purges', async () => {
    process.env.CRON_SECRET = 's3cret-cron-token-value';
    const cases = [
      new Request('http://localhost/api/cron/log-retention'),
      new Request('http://localhost/api/cron/log-retention', { headers: { authorization: 'Bearer wrong' } }),
      new Request('http://localhost/api/cron/log-retention', { headers: { authorization: 's3cret-cron-token-value' } }),
      new Request('http://localhost/api/cron/log-retention', { headers: { authorization: 'Bearer s3cret-cron-token-valuX' } }),
    ];
    for (const req of cases) {
      const res = await cronGet(req);
      expect(res.status).toBe(401);
    }
    expect(purgeMock.calls).toBe(0);
  });

  it('purges when the exact bearer secret matches and returns per-table counts', async () => {
    process.env.CRON_SECRET = 's3cret-cron-token-value';
    const res = await cronGet(
      new Request('http://localhost/api/cron/log-retention', { headers: { authorization: 'Bearer s3cret-cron-token-value' } }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.retention_days).toBe(7);
    expect(body.total).toBe(21);
    expect(body.deleted.audit_logs).toBe(5);
    expect(body.deleted.webhook_events).toBe(6);
    expect(purgeMock.calls).toBe(1);
  });

  it('returns 500 without leaking details when the purge fails', async () => {
    process.env.CRON_SECRET = 's3cret-cron-token-value';
    purgeMock.fail = true;
    const res = await cronGet(
      new Request('http://localhost/api/cron/log-retention', { headers: { authorization: 'Bearer s3cret-cron-token-value' } }),
    );
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/db down/);
  });
});
