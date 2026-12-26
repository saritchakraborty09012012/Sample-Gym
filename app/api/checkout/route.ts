import crypto from 'node:crypto';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { checkoutSchema, firstIssue } from '@/lib/validation';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { createRazorpayOrder, getPaymentsMode, mockPaymentSignature } from '@/lib/payments';
import { newMockId } from '@/lib/fulfillment';
import { sendMetaCapiEvent } from '@/lib/meta';

export const dynamic = 'force-dynamic';

type PlanRow = {
  id: string;
  slug: string;
  name: string;
  duration_months: number;
  price_inr: number;
  seats_total: number | null;
  seats_sold: number;
  joining_fee_inr: number | null;
};

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`checkout:${ip}`, 10, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: firstIssue(parsed.error) }, 400);
  const d = parsed.data;

  const mode = getPaymentsMode();
  if (mode === 'disabled') {
    return json(
      {
        ok: false,
        code: 'payments_disabled',
        error:
          'Online payment is not enabled yet. Please call or WhatsApp the gym to join, or pay at the gym.',
      },
      503,
    );
  }

  try {
    const sql = getSql();
    // Price and status always come from the database — never from the client.
    const plans = await sql<PlanRow[]>`
      select id, slug, name, duration_months, price_inr, seats_total, seats_sold, joining_fee_inr
      from public.membership_plans
      where slug = ${d.plan_slug} and active = true and terms_status = 'VERIFIED'
        and price_inr is not null and price_inr > 0 and duration_months is not null
        and (valid_from is null or valid_from <= current_date)
        and (valid_to is null or valid_to >= current_date)
      limit 1
    `;
    const plan = plans[0];
    if (!plan) {
      return json(
        { ok: false, code: 'plan_unavailable', error: 'This plan is not open for online purchase right now.' },
        404,
      );
    }
    if (plan.seats_total !== null && plan.seats_sold >= plan.seats_total) {
      return json({ ok: false, code: 'sold_out', error: 'This plan is currently full. Please contact the gym.' }, 409);
    }

    // Create gateway order first (for razorpay, outside the DB transaction)
    let gatewayOrderId: string;
    let mock: { payment_id: string; signature: string } | undefined;
    if (mode === 'mock') {
      gatewayOrderId = newMockId('mock_order');
      const mockPayId = newMockId('mock_pay');
      mock = {
        payment_id: mockPayId,
        signature: mockPaymentSignature(gatewayOrderId, mockPayId, process.env.MOCK_PAYMENT_SECRET!),
      };
    } else {
      const receipt = `t3_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
      gatewayOrderId = await createRazorpayOrder({
        amountInr: plan.price_inr,
        receipt,
        notes: { plan: plan.slug, gym: 'club-t3-sec4' },
      });
    }

    const result = await sql.begin(async (tx) => {
      let leadId: string;
      const existingLead = d.lead_id
        ? await tx<{ id: string; phone: string }[]>`
            select id, phone from public.leads where id = ${d.lead_id} limit 1
          `
        : [];
      if (existingLead[0] && existingLead[0].phone === d.phone) {
        leadId = existingLead[0].id;
        await tx`update public.leads set status = 'checkout_started', name = ${d.name}, email = ${d.email}, updated_at = now()
                 where id = ${leadId}`;
      } else {
        const leads = await tx<{ id: string }[]>`
          insert into public.leads (name, phone, email, source, consent, consent_at, status)
          values (${d.name}, ${d.phone}, ${d.email}, 'checkout', ${d.consent}, now(), 'checkout_started')
          returning id
        `;
        leadId = leads[0].id;
      }

      const memberships = await tx<{ id: string }[]>`
        insert into public.memberships (lead_id, plan_id, member_name, member_phone, member_email, status, price_paid_inr, auto_renew)
        values (${leadId}, ${plan.id}, ${d.name}, ${d.phone}, ${d.email}, 'pending_payment', ${plan.price_inr}, false)
        returning id
      `;
      const membershipId = memberships[0].id;

      const payments = await tx<{ id: string }[]>`
        insert into public.payments (membership_id, plan_id, amount_inr, currency, status, gateway, razorpay_order_id)
        values (${membershipId}, ${plan.id}, ${plan.price_inr}, 'INR', 'created', ${mode === 'mock' ? 'mock' : 'razorpay'}, ${gatewayOrderId})
        returning id
      `;
      const paymentId = payments[0].id;

      await tx`
        update public.memberships set razorpay_subscription_id = null, updated_at = now() where id = ${membershipId}
      `;
      await tx`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
        values ('checkout.created', 'payments', ${paymentId}, ${d.email},
                ${tx.json({ plan: plan.slug, amount_inr: plan.price_inr, mode, order_id: gatewayOrderId } as never)})`;
      return { leadId, membershipId, paymentId };
    });

    const eventId = crypto.randomUUID();
    const capi = await sendMetaCapiEvent({
      eventName: 'InitiateCheckout',
      eventId,
      email: d.email,
      phone: d.phone,
      clientIp: ip,
      userAgent: req.headers.get('user-agent') || undefined,
      valueInr: plan.price_inr,
      contentName: plan.slug,
    });

    return json({
      ok: true,
      mode,
      order_id: gatewayOrderId,
      amount_inr: plan.price_inr,
      currency: 'INR',
      plan: { slug: plan.slug, name: plan.name, duration_months: plan.duration_months },
      membership_id: result.membershipId,
      lead_id: result.leadId,
      event_id: eventId,
      meta_capi: capi.sent,
      key_id: mode === 'razorpay' ? process.env.RAZORPAY_KEY_ID : undefined,
      mock,
      prefill: { name: d.name, email: d.email, contact: d.phone },
    });
  } catch (err) {
    console.error('[api/checkout]', err);
    return json(
      { ok: false, code: 'gateway_error', error: 'Could not start the payment right now. Please call or WhatsApp the gym.' },
      502,
    );
  }
}
