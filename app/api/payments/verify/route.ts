import crypto from 'node:crypto';
import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { getPaymentsMode, mockPaymentSignature, verifyRazorpayPaymentSignature } from '@/lib/payments';
import { capturePaymentAndActivate } from '@/lib/fulfillment';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

const verifySchema = z.object({
  razorpay_order_id: z.string().trim().min(4).max(120),
  razorpay_payment_id: z.string().trim().min(4).max(120),
  razorpay_signature: z.string().trim().min(16).max(256),
});

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`verify:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: 'Invalid payment response' }, 400);
  const d = parsed.data;

  const mode = getPaymentsMode();
  if (mode === 'disabled') {
    return json({ ok: false, error: 'Online payments are not enabled.' }, 503);
  }

  let valid = false;
  if (mode === 'mock') {
    const expected = mockPaymentSignature(d.razorpay_order_id, d.razorpay_payment_id, process.env.MOCK_PAYMENT_SECRET!);
    valid = expected === d.razorpay_signature;
  } else {
    valid = verifyRazorpayPaymentSignature(
      d.razorpay_order_id,
      d.razorpay_payment_id,
      d.razorpay_signature,
      process.env.RAZORPAY_KEY_SECRET!,
    );
  }
  if (!valid) {
    try {
      const sql = getSql();
      await sql`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
        values ('payment.verify_failed', 'payments', ${d.razorpay_order_id}, 'public', ${sql.json({ mode } as never)})`;
    } catch {
      /* best-effort audit */
    }
    return json({ ok: false, code: 'invalid_signature', error: 'Payment signature could not be verified.' }, 400);
  }

  try {
    const sql = getSql();
    const rows = await sql<{ id: string; gateway: string }[]>`
      select id, gateway from public.payments where razorpay_order_id = ${d.razorpay_order_id} limit 1
    `;
    const payment = rows[0];
    if (!payment) return json({ ok: false, error: 'Payment order not found.' }, 404);
    if (mode === 'mock' && payment.gateway !== 'mock') {
      return json({ ok: false, error: 'Payment gateway mismatch.' }, 400);
    }

    const captured = await capturePaymentAndActivate({
      razorpayOrderId: d.razorpay_order_id,
      razorpayPaymentId: d.razorpay_payment_id,
      signature: d.razorpay_signature,
      method: mode === 'mock' ? 'mock' : 'checkout',
      raw: { via: 'verify', mode },
    });

    const meta = await sql<{ amount_inr: number; status: string; membership_id: string | null; plan_slug: string | null; plan_name: string | null }[]>`
      select p.amount_inr, p.status, p.membership_id, mp.slug as plan_slug, mp.name as plan_name
      from public.payments p left join public.membership_plans mp on mp.id = p.plan_id
      where p.razorpay_order_id = ${d.razorpay_order_id} limit 1
    `;
    const info = meta[0];

    if (!captured.applied) {
      return json({
        ok: true,
        duplicate: true,
        status: info?.status || 'captured',
        payment_id: payment.id,
        membership_id: captured.membershipId || info?.membership_id || undefined,
        event_id: null,
      });
    }

    const eventId = crypto.randomUUID();
    const leadRows = captured.membershipId
      ? await sql<{ member_email: string | null; member_phone: string; member_name: string }[]>`
          select member_email, member_phone, member_name from public.memberships where id = ${captured.membershipId} limit 1
        `
      : [];
    const lead = leadRows[0];
    const capi = await sendMetaCapiEvent({
      eventName: 'Purchase',
      eventId,
      email: lead?.member_email || undefined,
      phone: lead?.member_phone,
      clientIp: ip,
      userAgent: req.headers.get('user-agent') || undefined,
      valueInr: info?.amount_inr,
      contentName: info?.plan_slug || undefined,
    });
    await sql`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
      values ('payment.verified', 'payments', ${payment.id}, 'public',
              ${sql.json({ mode, event_id: eventId, capi: capi.sent, membership_id: captured.membershipId || null } as never)})`;

    return json({
      ok: true,
      duplicate: false,
      status: info?.status || 'captured',
      payment_id: payment.id,
      membership_id: captured.membershipId || info?.membership_id || undefined,
      event_id: eventId,
      amount_inr: info?.amount_inr,
      plan_name: info?.plan_name || undefined,
      meta_capi: capi.sent,
    });
  } catch (err) {
    console.error('[api/payments/verify]', err);
    return json({ ok: false, error: 'Could not verify the payment right now. Please contact the gym.' }, 500);
  }
}
