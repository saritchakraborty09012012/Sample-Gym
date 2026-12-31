import { adminGate } from '@/lib/auth';
import { json } from '@/lib/http';
import { getMechanicDashboard, runMechanic } from '@/lib/mechanic/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** GET /api/admin/mechanic — latest run, findings, history, config and recent guide logs. Admin only. */
export async function GET(req: Request) {
  const gate = await adminGate(req, 'dashboard.view');
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);
  try {
    const dashboard = await getMechanicDashboard();
    return json(dashboard);
  } catch (err) {
    console.error('[api/admin/mechanic GET]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'Could not load the Mechanic dashboard.' }, 500);
  }
}

/** POST /api/admin/mechanic — manually run the system check. Admin only (dashboard.view). */
export async function POST(req: Request) {
  const gate = await adminGate(req, 'dashboard.view');
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);

  let action = 'run';
  try {
    const text = await req.text();
    if (text.trim()) {
      const body = JSON.parse(text) as { action?: unknown };
      if (typeof body.action === 'string') action = body.action;
    }
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  if (action !== 'run') return json({ ok: false, error: 'Unknown Mechanic action' }, 400);

  try {
    const result = await runMechanic({ trigger: 'manual', actorEmail: gate.user.email });
    const dashboard = await getMechanicDashboard();
    return json({ ok: true, ...result, dashboard });
  } catch (err) {
    console.error('[api/admin/mechanic POST]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'Mechanic could not finish the check. Please try again.' }, 500);
  }
}
