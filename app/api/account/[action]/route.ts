import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { requireUser } from '@/lib/auth';
import { getPaymentsMode } from '@/lib/payments';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const profileSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}$/, 'Enter a valid 10-digit Indian mobile number')
    .transform((v) => v.replace(/[\s-]/g, '')),
});
const requestPlanSchema = z.object({ plan_id: z.string().uuid() });

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const ip = clientIp(req);
  const rl = rateLimit(`account:${ip}`, 60, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  const { action } = await ctx.params;
  const user = await requireUser(req);
  if (!user) return json({ ok: false, error: 'Please sign in to continue.' }, 401);
  if (user.deleted) {
    return json(
      { ok: false, code: 'account_removed', error: 'This membership account has been removed by the gym. Contact the gym desk to restore it.' },
      403,
    );
  }

  const sql = getSql();
  try {
    if (action === 'me') {
      // Claim any guest purchases made with the same verified account email.
      if (user.email) {
        await sql`
          update public.memberships set user_id = ${user.id}, updated_at = now()
          where user_id is null and lower(member_email) = lower(${user.email})
        `;
        await sql`
          update public.payments set user_id = ${user.id}, updated_at = now()
          where user_id is null and membership_id in (select id from public.memberships where user_id = ${user.id})
        `;
      }
      const profiles = await sql<
        { id: string; email: string | null; full_name: string | null; phone: string | null; role: string; date_of_birth: string | null }[]
      >`
        select id, email, full_name, phone, role, date_of_birth::text from public.profiles where id = ${user.id} limit 1
      `;
      const memberships = await sql`
        select m.id, m.plan_id, m.status, m.start_date::text, m.expiry_date::text, m.auto_renew, m.price_paid_inr,
               m.razorpay_subscription_id is not null as has_subscription, m.cancelled_at::text,
               mp.name as plan_name, mp.slug as plan_slug, mp.duration_months, mp.features as plan_features,
               mp.price_inr as plan_price_inr,
               rp.name as requested_plan_name, rp.slug as requested_plan_slug, m.requested_at::text,
               m.created_at::text
        from public.memberships m
        left join public.membership_plans mp on mp.id = m.plan_id
        left join public.membership_plans rp on rp.id = m.requested_plan_id
        where m.user_id = ${user.id}
        order by m.created_at desc
      `;
      const payments = await sql`
        select p.id, p.amount_inr, p.status, p.gateway, p.method, p.payment_mode, p.paid_at::text, p.created_at::text,
               p.verified_at::text, p.razorpay_payment_id, p.recorded_by_email, p.reference_note,
               mp.name as plan_name, m.id as membership_id
        from public.payments p
        left join public.membership_plans mp on mp.id = p.plan_id
        left join public.memberships m on m.id = p.membership_id
        where p.user_id = ${user.id}
           or p.membership_id in (select id from public.memberships where user_id = ${user.id})
        order by coalesce(p.paid_at, p.created_at) desc
      `;
      const plans = await sql`
        select id, slug, name, description, duration_months, price_inr, features, pt_included, sort_order
        from public.membership_plans
        where active = true and terms_status = 'VERIFIED' and price_inr is not null and duration_months is not null
          and (valid_from is null or valid_from <= current_date)
          and (valid_to is null or valid_to >= current_date)
        order by sort_order asc, created_at asc
      `;
      return json({
        ok: true,
        profile: profiles[0] || {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          phone: user.phone,
          role: user.role,
          date_of_birth: null,
        },
        memberships,
        payments,
        plans,
        payments_mode: getPaymentsMode(),
      });
    }

    if (action === 'profile') {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return json({ ok: false, error: 'Invalid request body' }, 400);
      }
      const parsed = profileSchema.safeParse(body);
      if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Check your details' }, 400);
      await sql`insert into public.profiles (id, email, full_name, phone, role)
                values (${user.id}, ${user.email}, ${parsed.data.full_name}, ${parsed.data.phone}, 'member')
                on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone, updated_at = now()`;
      return json({ ok: true });
    }

    if (action === 'request-plan') {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return json({ ok: false, error: 'Invalid request body' }, 400);
      }
      const parsed = requestPlanSchema.safeParse(body);
      if (!parsed.success) return json({ ok: false, error: 'Choose a valid plan.' }, 400);
      const plans = await sql<
        {
          id: string;
          slug: string;
          name: string;
          duration_months: number;
          price_inr: number;
          active: boolean;
          terms_status: string;
          valid_from: string | null;
          valid_to: string | null;
        }[]
      >`
        select id, slug, name, duration_months, price_inr, active, terms_status, valid_from::text, valid_to::text
        from public.membership_plans where id = ${parsed.data.plan_id} limit 1`;
      const plan = plans[0];
      const today = new Date().toISOString().slice(0, 10);
      const available =
        plan &&
        plan.active &&
        plan.terms_status === 'VERIFIED' &&
        plan.price_inr !== null &&
        plan.duration_months !== null &&
        (!plan.valid_from || plan.valid_from <= today) &&
        (!plan.valid_to || plan.valid_to >= today);
      if (!plan || !available) {
        return json({ ok: false, code: 'plan_unavailable', error: 'This plan is not open right now. Please call the gym desk.' }, 404);
      }
      if (getPaymentsMode() !== 'disabled') {
        return json({ ok: true, redirect: `/checkout?plan=${encodeURIComponent(plan.slug)}` });
      }
      const current = await sql<{ id: string }[]>`
        select id from public.memberships
        where user_id = ${user.id} and status in ('active', 'expiring')
        order by created_at desc limit 1`;
      const membershipId = current[0]?.id ?? null;
      if (membershipId) {
        await sql`update public.memberships set requested_plan_id = ${plan.id}, requested_at = now(), updated_at = now()
                  where id = ${membershipId}`;
      }
      await sql`insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
        values (${user.id}, ${user.email}, 'membership.plan_requested', 'membership_plans', ${plan.id},
                ${sql.json({ plan_slug: plan.slug, plan_name: plan.name, membership_id: membershipId, online: false } as never)})`;
      return json({
        ok: true,
        requested: true,
        message: `Request for ${plan.name} recorded. Online payment is not enabled yet — please pay at the gym desk. The team will activate or change your plan once payment is received.`,
      });
    }

    if (action === 'cancel' || action === 'delete') {
      return json(
        {
          ok: false,
          code: 'self_cancel_blocked',
          error: 'Members cannot cancel or delete their own membership. Please speak to the gym desk; only an admin can remove a member account.',
        },
        403,
      );
    }

    return json({ ok: false, error: 'Unknown action' }, 404);
  } catch (err) {
    console.error('[api/account]', err);
    return json({ ok: false, error: 'Something went wrong. Please try again.' }, 500);
  }
}
