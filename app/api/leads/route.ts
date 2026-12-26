import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { leadSchema, firstIssue } from '@/lib/validation';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`lead:${ip}`, 8, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: firstIssue(parsed.error) }, 400);
  const d = parsed.data;

  try {
    const sql = getSql();
    const rows = await sql<{ id: string }[]>`
      insert into public.leads (name, phone, email, goal, source, utm_source, utm_medium, utm_campaign,
        utm_content, utm_term, fbclid, consent, consent_at, status)
      values (${d.name}, ${d.phone}, ${d.email || null}, ${d.goal || null}, ${d.source || 'website'},
        ${d.utm_source || null}, ${d.utm_medium || null}, ${d.utm_campaign || null}, ${d.utm_content || null},
        ${d.utm_term || null}, ${d.fbclid || null}, ${d.consent}, now(), 'new')
      returning id
    `;
    const id = rows[0].id;
    const eventId = crypto.randomUUID();
    const capi = await sendMetaCapiEvent({
      eventName: 'Lead',
      eventId,
      email: d.email || undefined,
      phone: d.phone,
      clientIp: ip,
      userAgent: req.headers.get('user-agent') || undefined,
      fbc: d.fbclid ? `fb.1.${Date.now()}.${d.fbclid}` : undefined,
    });
    await sql`insert into public.audit_logs (action, entity, entity_id, details, actor_email)
      values ('lead.created', 'leads', ${id}, ${sql.json({ source: d.source || 'website', capi: capi.sent } as never)}, 'public')`;
    return json({ ok: true, id, event_id: eventId, meta_capi: capi.sent }, 201);
  } catch (err) {
    console.error('[api/leads]', err);
    return json({ ok: false, error: 'Could not save your enquiry right now. Please call or WhatsApp the gym.' }, 500);
  }
}
