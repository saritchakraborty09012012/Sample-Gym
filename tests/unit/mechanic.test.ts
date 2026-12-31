import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MechanicFinding } from '@/lib/mechanic/types';

const mechanicMock = vi.hoisted(() => ({
  runCalls: [] as { trigger: string; actorEmail?: string | null }[],
  dashboard: { ok: true, latest: null, runs: [], config: {}, guideLogs: [] },
}));

const authMock = vi.hoisted(() => ({
  gateResult: { ok: true, user: { email: 'owner@example.com' } } as unknown,
  lastPermission: '',
}));

vi.mock('@/lib/mechanic/run', () => ({
  runMechanic: async (opts: { trigger: string; actorEmail?: string | null }) => {
    mechanicMock.runCalls.push(opts);
    return {
      persisted: true,
      run: {
        id: 'run-1',
        trigger: opts.trigger,
        actor_email: opts.actorEmail ?? null,
        status: 'healthy',
        headline: 'All systems healthy',
        summary: 'ok',
        ai_summary: null,
        checks_run: 10,
        ok_count: 10,
        fixed_count: 0,
        unresolved_count: 0,
        duration_ms: 12,
        error: null,
        created_at: new Date().toISOString(),
        finished_at: new Date().toISOString(),
      },
      findings: [],
    };
  },
  getMechanicDashboard: async () => mechanicMock.dashboard,
  summarizeFindings: (findings: MechanicFinding[]) => {
    const unresolved = findings.filter((f) => f.status === 'unresolved').length;
    return { unresolved };
  },
  SAFE_FIX_REGISTRY: [],
  MECHANIC_SCHEDULE: '0 2 * * *',
  MECHANIC_SCHEDULE_LABEL: 'Daily at 07:30 IST (02:00 UTC)',
  mechanicConfig: () => ({}),
}));

vi.mock('@/lib/auth', () => ({
  adminGate: async (_req: Request, permission: string) => {
    authMock.lastPermission = permission;
    return authMock.gateResult;
  },
}));

import { GET as cronGet } from '@/app/api/cron/mechanic/route';
import { GET as adminMechanicGet, POST as adminMechanicPost } from '@/app/api/admin/mechanic/route';

const ORIGINAL_CRON = process.env.CRON_SECRET;

describe('Mechanic Agent', () => {
  beforeEach(() => {
    mechanicMock.runCalls = [];
    authMock.gateResult = { ok: true, user: { email: 'owner@example.com' } };
  });
  afterEach(() => {
    if (ORIGINAL_CRON === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = ORIGINAL_CRON;
  });

  describe('daily cron route auth', () => {
    it('returns 503 when CRON_SECRET is not configured (never open by default)', async () => {
      delete process.env.CRON_SECRET;
      const res = await cronGet(new Request('http://localhost/api/cron/mechanic'));
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.error).not.toMatch(/healthy|checks/i);
      expect(mechanicMock.runCalls.length).toBe(0);
    });

    it('returns 401 for missing or wrong bearer token and does not run', async () => {
      process.env.CRON_SECRET = 's3cret-cron-token-value';
      const cases = [
        new Request('http://localhost/api/cron/mechanic'),
        new Request('http://localhost/api/cron/mechanic', { headers: { authorization: 'Bearer wrong' } }),
        new Request('http://localhost/api/cron/mechanic', { headers: { authorization: 's3cret-cron-token-value' } }),
        new Request('http://localhost/api/cron/mechanic', { headers: { authorization: 'Bearer s3cret-cron-token-valuX' } }),
      ];
      for (const req of cases) {
        const res = await cronGet(req);
        expect(res.status).toBe(401);
      }
      expect(mechanicMock.runCalls.length).toBe(0);
    });

    it('runs the scheduled check when the exact bearer secret matches', async () => {
      process.env.CRON_SECRET = 's3cret-cron-token-value';
      const res = await cronGet(
        new Request('http://localhost/api/cron/mechanic', { headers: { authorization: 'Bearer s3cret-cron-token-value' } }),
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.status).toBe('healthy');
      expect(mechanicMock.runCalls).toEqual([{ trigger: 'scheduled', actorEmail: 'cron' }]);
    });
  });

  describe('admin-only mechanic endpoints', () => {
    it('GET rejects non-admin callers with the gate status and leaks nothing', async () => {
      authMock.gateResult = { ok: false, status: 403, error: 'Not allowed' };
      const res = await adminMechanicGet(new Request('http://localhost/api/admin/mechanic'));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ ok: false, error: 'Not allowed' });
      expect(authMock.lastPermission).toBe('dashboard.view');
    });

    it('POST rejects non-admin callers before running anything', async () => {
      authMock.gateResult = { ok: false, status: 401, error: 'Unauthorized' };
      const res = await adminMechanicPost(new Request('http://localhost/api/admin/mechanic', { method: 'POST', body: JSON.stringify({ action: 'run' }) }));
      expect(res.status).toBe(401);
      expect(mechanicMock.runCalls.length).toBe(0);
    });

    it('GET returns the dashboard for admins only', async () => {
      const res = await adminMechanicGet(new Request('http://localhost/api/admin/mechanic'));
      expect(res.status).toBe(200);
      expect((await res.json()).ok).toBe(true);
      expect(authMock.lastPermission).toBe('dashboard.view');
    });

    it('POST runs a manual check for admins and rejects unknown actions', async () => {
      const okRes = await adminMechanicPost(
        new Request('http://localhost/api/admin/mechanic', { method: 'POST', body: JSON.stringify({ action: 'run' }) }),
      );
      expect(okRes.status).toBe(200);
      const okBody = await okRes.json();
      expect(okBody.ok).toBe(true);
      expect(okBody.run.trigger).toBe('manual');
      expect(mechanicMock.runCalls).toEqual([{ trigger: 'manual', actorEmail: 'owner@example.com' }]);

      const badRes = await adminMechanicPost(
        new Request('http://localhost/api/admin/mechanic', { method: 'POST', body: JSON.stringify({ action: 'drop_everything' }) }),
      );
      expect(badRes.status).toBe(400);
      expect(mechanicMock.runCalls.length).toBe(1);

      const badJson = await adminMechanicPost(new Request('http://localhost/api/admin/mechanic', { method: 'POST', body: 'not-json' }));
      expect(badJson.status).toBe(400);
    });
  });


});

// Separate suite: real module (not the mocked one above) for pure helpers.
describe('Mechanic pure helpers', () => {
  it('summarises healthy, fixed and attention runs in plain language', async () => {
    const actual = await vi.importActual<typeof import('@/lib/mechanic/run')>('@/lib/mechanic/run');
    const base: MechanicFinding = {
      check_key: 'k',
      category: 'Test',
      title: 't',
      severity: 'info',
      status: 'ok',
      summary: 's',
      impact: 'i',
      action_taken: 'a',
    };
    const allOk = actual.summarizeFindings([base, { ...base, check_key: 'k2' }]);
    expect(allOk.runStatus).toBe('healthy');
    expect(allOk.headline).toBe('All systems healthy');
    expect(allOk.summary).toContain('Checked 2 areas');
    expect(allOk.ok).toBe(2);

    const fixed = actual.summarizeFindings([base, { ...base, check_key: 'k2', status: 'fixed', severity: 'warning' }]);
    expect(fixed.runStatus).toBe('fixed');
    expect(fixed.headline).toBe('Fixed 1 issue automatically');
    expect(fixed.fixed).toBe(1);

    const attention = actual.summarizeFindings([
      base,
      { ...base, check_key: 'k2', status: 'unresolved', severity: 'critical' },
      { ...base, check_key: 'k3', status: 'unresolved', severity: 'warning' },
    ]);
    expect(attention.runStatus).toBe('attention');
    expect(attention.headline).toBe('2 issues need attention');
    expect(attention.summary).toContain('1 healthy');
    expect(attention.unresolved).toBe(2);
  });

  it('safe-fix registry only contains the narrow expiry cleanup', async () => {
    const actual = await vi.importActual<typeof import('@/lib/mechanic/run')>('@/lib/mechanic/run');
    expect(actual.SAFE_FIX_REGISTRY.map((f) => f.key)).toEqual(['expire_past_memberships']);
    expect(actual.MECHANIC_SCHEDULE).toBe('0 2 * * *');
  });

  it('mechanicConfig reports configured secrets without leaking their values', async () => {
    const actual = await vi.importActual<typeof import('@/lib/mechanic/run')>('@/lib/mechanic/run');
    const saved = { cron: process.env.CRON_SECRET, freeai: process.env.FREEAI_API_KEY };
    try {
      process.env.CRON_SECRET = 'my-hidden-cron-secret';
      process.env.FREEAI_API_KEY = 'my-hidden-ai-key';
      const cfg = actual.mechanicConfig();
      expect(cfg.cronConfigured).toBe(true);
      expect(cfg.freeAiConfigured).toBe(true);
      const text = JSON.stringify(cfg);
      expect(text).not.toContain('my-hidden-cron-secret');
      expect(text).not.toContain('my-hidden-ai-key');
      expect(cfg.schedule).toBe('0 2 * * *');

      delete process.env.CRON_SECRET;
      delete process.env.FREEAI_API_KEY;
      const cfg2 = actual.mechanicConfig();
      expect(cfg2.cronConfigured).toBe(false);
      expect(cfg2.freeAiConfigured).toBe(false);
    } finally {
      if (saved.cron === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = saved.cron;
      if (saved.freeai === undefined) delete process.env.FREEAI_API_KEY;
      else process.env.FREEAI_API_KEY = saved.freeai;
    }
  });
});
