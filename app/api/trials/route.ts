import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { trialSchema, firstIssue } from '@/lib/validation';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`trial:${ip}`, 6, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = trialSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: firstIssue(parsed.error) }, 400);
  const d = parsed.data;

  const sql = getSql();
  try {
    const result = await sql.begin(async (tx) => {
      const leads = await tx<{ id: string }[]>`
        insert into public.leads (name, phone, email, goal, source, utm_source, utm_medium, utm_campaign,
          utm_content, utm_term, fbclid, consent, consent_at, status, trial_status)
        values (${d.name}, ${d.phone}, ${d.email || null}, ${d.goal || null}, ${d.source || 'trial'},
          ${d.utm_source || null}, ${d.utm_medium || null}, ${d.utm_campaign || null}, ${d.utm_content || null},
          ${d.utm_term || null}, ${d.fbclid || null}, ${d.consent}, now(), 'trial_booked', 'requested')
        returning id
      `;
      const leadId = leads[0].id;
      const trials = await tx<{ id: string }[]>`
        insert into public.trials (lead_id, name, phone, email, preferred_date, preferred_slot, interest, consent, status)
        values (${leadId}, ${d.name}, ${d.phone}, ${d.email || null}, ${d.preferred_date || null},
          ${d.preferred_slot || null}, ${d.interest || d.goal || null}, ${d.consent}, 'requested')
        returning id
      `;
      return { leadId, trialId: trials[0].id };
    });

    const eventId = crypto.randomUUID();
    const capi = await sendMetaCapiEvent({
      eventName: 'Schedule',
      eventId,
      email: d.email || undefined,
      phone: d.phone,
      clientIp: ip,
      userAgent: req.headers.get('user-agent') || undefined,
    });
    await sql`insert into public.audit_logs (action, entity, entity_id, details, actor_email)
      values ('trial.requested', 'trials', ${result.trialId}, ${sql.json({ lead_id: result.leadId, event_id: eventId, capi: capi.sent } as never)}, 'public')`;
    return json({ ok: true, ...result, event_id: eventId, meta_capi: capi.sent }, 201);
  } catch (err) {
    console.error('[api/trials]', err);
    return json({ ok: false, error: 'Could not book your trial right now. Please call or WhatsApp the gym.' }, 500);
  }
}
