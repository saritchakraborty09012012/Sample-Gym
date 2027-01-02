import crypto from 'node:crypto';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { checkoutSchema, firstIssue } from '@/lib/validation';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import {
  activeMembershipMessage,
  autopayPeriodForMonths,
  checkoutPurpose,
  createRazorpayOrder,
  createRazorpaySubscription,
  getPaymentsMode,
  isActiveMembership,
  mockPaymentSignature,
  razorpayKeyMode,
} from '@/lib/payments';
import { istDate, newMockId } from '@/lib/fulfillment';
import { getUserFromRequest, type AuthUser } from '@/lib/auth';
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

type CurrentMembership = {
  id: string;
  plan_id: string | null;
  status: string;
  razorpay_subscription_id: string | null;
  subscription_status: string | null;
};

const MAX_BODY_BYTES = 32 * 1024;

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`checkout:${ip}`, 10, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body too large' }, 413);
  }
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body too large' }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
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

  // Optional member session: signed-in members pay against their existing membership (renew / switch) and can set up autopay.
  let user: AuthUser | null = null;
  if (req.headers.get('authorization')) {
    user = await getUserFromRequest(req).catch(() => null);
    if (user?.deleted) {
      return json(
        { ok: false, code: 'account_removed', error: 'This membership account has been removed by the gym. Contact the gym desk to restore it.' },
        403,
      );
    }
  }

  const autopay = d.autopay === true;

  try {
    const sql = getSql();
    // Price and status always come from the database - never from the client.
    const plans = await sql<PlanRow[]>`
      select id, slug, name, duration_months, price_inr, seats_total, seats_sold, joining_fee_inr
      from public.membership_plans
      where slug = ${d.plan_slug} and active = true and terms_status = 'VERIFIED'
        and (publish_at is null or publish_at <= now())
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

    // D-066: an existing member whose membership is still active cannot pay again - not for a
    // one-time plan and not for a new autopay mandate. The member is identified by email
    // (case-insensitive) and, when signed in, by their account id. A new purchase is accepted only
    // once the current membership has expired (status expired, or expiry date before today IST).
    const emailLower = d.email.trim().toLowerCase();
    const todayIso = istDate(new Date());
    const activeRows = user
      ? await sql<{ id: string; status: string; expiry_date: string | null }[]>`
          select id, status, expiry_date::text as expiry_date from public.memberships
          where status in ('active', 'expiring')
            and (expiry_date is null or expiry_date >= ${todayIso})
            and (lower(btrim(coalesce(member_email, ''))) = ${emailLower} or user_id = ${user.id})
          order by expiry_date desc nulls first limit 1
        `
      : await sql<{ id: string; status: string; expiry_date: string | null }[]>`
          select id, status, expiry_date::text as expiry_date from public.memberships
          where status in ('active', 'expiring')
            and (expiry_date is null or expiry_date >= ${todayIso})
            and lower(btrim(coalesce(member_email, ''))) = ${emailLower}
          order by expiry_date desc nulls first limit 1
        `;
    const activeMembership = activeRows[0] ?? null;
    if (activeMembership && isActiveMembership(activeMembership, todayIso)) {
      return json(
        {
          ok: false,
          code: 'already_active',
          error: activeMembershipMessage(activeMembership.expiry_date),
          active_until: activeMembership.expiry_date ?? undefined,
        },
        409,
      );
    }

    const currentRows = user
      ? await sql<CurrentMembership[]>`
          select id, plan_id, status, razorpay_subscription_id, subscription_status from public.memberships
          where user_id = ${user.id} and status in ('active', 'expiring', 'expired')
          order by created_at desc limit 1
        `
      : [];
    const current = currentRows[0] ?? null;
    const purpose = checkoutPurpose(Boolean(current), Boolean(current && current.plan_id === plan.id));

    // Autopay (Razorpay subscription mandate): only when the plan has a subscription plan id for the current key mode (test/live).
    let subPlan: { razorpay_plan_id: string; total_count: number } | null = null;
    if (autopay) {
      if (mode !== 'razorpay') {
        return json(
          { ok: false, code: 'autopay_unavailable', error: 'Auto-renew (autopay) is not available right now. Please pay one-time instead.' },
          409,
        );
      }
      if (!user) {
        return json(
          { ok: false, code: 'login_required', error: 'Please log in to your member account to set up auto-renew (autopay).' },
          401,
        );
      }
      // The mapped Razorpay plan must match the current DB plan exactly: if the gym changed the price or
      // duration and the mapping was not regenerated (npm run razorpay:setup), refuse autopay rather than
      // creating a mandate that would charge the wrong amount or credit the wrong term.
      const expectedPeriod = autopayPeriodForMonths(plan.duration_months);
      if (!expectedPeriod) {
        return json(
          { ok: false, code: 'autopay_unavailable', error: 'Auto-renew (autopay) is not available for this plan. Please pay one-time instead.' },
          409,
        );
      }
      const mapped = await sql<
        { razorpay_plan_id: string; total_count: number; amount_inr: number; period: string; interval_count: number }[]
      >`
        select razorpay_plan_id, total_count, amount_inr, period, interval_count from public.razorpay_plan_map
        where plan_slug = ${plan.slug} and mode = ${razorpayKeyMode()} limit 1
      `;
      const mapping = mapped[0];
      const mappingMatches =
        Boolean(mapping) &&
        mapping.amount_inr === plan.price_inr &&
        mapping.period === expectedPeriod.period &&
        mapping.interval_count === expectedPeriod.interval &&
        mapping.total_count > 0;
      subPlan = mappingMatches ? { razorpay_plan_id: mapping.razorpay_plan_id, total_count: mapping.total_count } : null;
      if (!subPlan) {
        return json(
          {
            ok: false,
            code: 'autopay_unavailable',
            error: 'Auto-renew (autopay) is not switched on for this plan right now. Please pay one-time instead.',
          },
          409,
        );
      }
    }

    // Note: an existing autopay mandate is NOT cancelled here. Cancelling before the replacement settles
    // would silently remove the member's autopay if they abandon the new checkout. The old mandate is stopped
    // at cycle end only after the replacement / one-time payment is actually captured (see lib/fulfillment.ts).

    // Create the gateway object first (outside the DB transaction).
    let gatewayOrderId: string | null = null;
    let subscriptionId: string | null = null;
    let mock: { payment_id: string; signature: string } | undefined;
    if (autopay && subPlan) {
      const sub = await createRazorpaySubscription({
        planId: subPlan.razorpay_plan_id,
        totalCount: subPlan.total_count,
        notes: { plan: plan.slug, gym: 'club-t3-sec4', purpose },
      });
      subscriptionId = sub.id;
    } else if (mode === 'mock') {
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
        notes: { plan: plan.slug, gym: 'club-t3-sec4', purpose },
      });
    }

    const result = await sql.begin(async (tx) => {
      let leadId: string | null = null;
      if (!user) {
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
      }

      let membershipId: string;
      if (purpose === 'new' || !current) {
        // First purchase: a membership row waiting for payment. Reuse an existing pending row for the same
        // member / lead and plan instead of creating a new duplicate row on every abandoned retry.
        const reusable = user
          ? await tx<{ id: string }[]>`
              select id from public.memberships
              where user_id = ${user.id} and status = 'pending_payment' and plan_id = ${plan.id}
              order by created_at desc limit 1 for update
            `
          : leadId
            ? await tx<{ id: string }[]>`
                select id from public.memberships
                where user_id is null and lead_id = ${leadId} and status = 'pending_payment' and plan_id = ${plan.id}
                order by created_at desc limit 1 for update
              `
            : [];
        if (reusable[0]) {
          membershipId = reusable[0].id;
          await tx`
            update public.memberships set member_name = ${d.name}, member_phone = ${d.phone}, member_email = ${d.email},
              user_id = coalesce(user_id, ${user?.id ?? null}), updated_at = now()
            where id = ${membershipId}
          `;
        } else {
          const memberships = await tx<{ id: string }[]>`
            insert into public.memberships (user_id, lead_id, plan_id, member_name, member_phone, member_email, status, price_paid_inr, auto_renew)
            values (${user?.id ?? null}, ${leadId}, ${plan.id}, ${d.name}, ${d.phone}, ${d.email}, 'pending_payment', ${plan.price_inr}, false)
            returning id
          `;
          membershipId = memberships[0].id;
        }
      } else {
        // Renewal / switch of the member's current active membership: the payment row carries the new plan and purpose.
        membershipId = current.id;
        await tx`
          update public.memberships set member_name = ${d.name}, member_phone = ${d.phone}, member_email = ${d.email}, updated_at = now()
          where id = ${membershipId}
        `;
      }

      // The subscription id is stored on the payment row only; the membership is linked to the mandate when
      // its first charge settles (recordSubscriptionCharge), so an abandoned mandate never replaces the
      // member's existing plan / subscription details.
      const payments = await tx<{ id: string }[]>`
        insert into public.payments (membership_id, user_id, plan_id, amount_inr, currency, status, gateway,
          razorpay_order_id, razorpay_subscription_id, purpose)
        values (${membershipId}, ${user?.id ?? null}, ${plan.id}, ${plan.price_inr}, 'INR', 'created',
          ${mode === 'mock' ? 'mock' : 'razorpay'}, ${gatewayOrderId}, ${subscriptionId},
          ${subscriptionId ? 'subscription' : purpose})
        returning id
      `;
      const paymentId = payments[0].id;

      await tx`insert into public.audit_logs (action, entity, entity_id, actor_email, details)
        values ('checkout.created', 'payments', ${paymentId}, ${d.email},
                ${tx.json({
                  plan: plan.slug,
                  amount_inr: plan.price_inr,
                  mode,
                  purpose: subscriptionId ? 'subscription' : purpose,
                  order_id: gatewayOrderId,
                  subscription_id: subscriptionId,
                  member: Boolean(user),
                } as never)})`;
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
      order_id: gatewayOrderId ?? undefined,
      subscription_id: subscriptionId ?? undefined,
      autopay: Boolean(subscriptionId),
      purpose: subscriptionId ? 'subscription' : purpose,
      amount_inr: plan.price_inr,
      currency: 'INR',
      plan: { slug: plan.slug, name: plan.name, duration_months: plan.duration_months },
      membership_id: result.membershipId,
      lead_id: result.leadId ?? undefined,
      event_id: eventId,
      meta_capi: capi.sent,
      key_id: mode === 'razorpay' ? process.env.RAZORPAY_KEY_ID : undefined,
      mock,
      prefill: { name: d.name, email: d.email, contact: d.phone },
    });
  } catch (err) {
    console.error('[api/checkout]', err);
    const e = err as { status?: number; code?: string };
    if (autopay && (e.status === 401 || e.status === 404)) {
      return json(
        { ok: false, code: 'autopay_unavailable', error: 'Auto-renew (autopay) could not be started for this plan. Please pay one-time instead.' },
        409,
      );
    }
    return json(
      { ok: false, code: 'gateway_error', error: 'Could not start the payment right now. Please call or WhatsApp the gym.' },
      502,
    );
  }
}
