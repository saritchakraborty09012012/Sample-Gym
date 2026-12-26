import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { enquirySchema, firstIssue } from '@/lib/validation';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`enquiry:${ip}`, 6, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: firstIssue(parsed.error) }, 400);
  const d = parsed.data;
  try {
    const sql = getSql();
    const rows = await sql<{ id: string }[]>`
      insert into public.enquiries (name, phone, email, topic, message, source, consent)
      values (${d.name}, ${d.phone}, ${d.email || null}, ${d.topic || null}, ${d.message}, 'contact', ${d.consent})
      returning id
    `;
    return json({ ok: true, id: rows[0].id }, 201);
  } catch (err) {
    console.error('[api/enquiries]', err);
    return json({ ok: false, error: 'Could not send your message right now. Please call or WhatsApp the gym.' }, 500);
  }
}
