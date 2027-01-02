import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { requireUser } from '@/lib/auth';
import {
  activeMembershipMessage,
  cancelRazorpaySubscription,
  getPaymentsMode,
  isActiveMembership,
  isSubscriptionAlreadyStoppedError,
} from '@/lib/payments';
import { istDate } from '@/lib/fulfillment';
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
      // Claim guest purchases only when BOTH the email and the mobile number on the purchase match the
      // account's registered profile (sign-up requires the mobile number the gym has on file). Email
      // alone is not proof of ownership, so it must never be enough to attach someone else's purchase.
      if (user.email) {
        await sql`
          update public.memberships set user_id = ${user.id}, updated_at = now()
          where user_id is null and lower(member_email) = lower(${user.email})
            and length(regexp_replace(coalesce((select phone from public.profiles where id = ${user.id}), ''), '[^0-9]', '', 'g')) >= 10
            and right(regexp_replace(coalesce(member_phone, ''), '[^0-9]', '', 'g'), 10)
              = right(regexp_replace(coalesce((select phone from public.profiles where id = ${user.id}), ''), '[^0-9]', '', 'g'), 10)
        `;
        await sql`
          update public.payments set user_id = ${user.id}, updated_at = now()
          where user_id is null and membership_id in (select id from public.memberships where user_id = ${user.id})
        `;
      }
      const profiles = await sql<
        {
          id: string;
          email: string | null;
          full_name: string | null;
          phone: string | null;
          role: string;
          date_of_birth: string | null;
          photo_url: string | null;
        }[]
      >`
        select id, email, full_name, phone, role, date_of_birth::text, photo_url from public.profiles where id = ${user.id} limit 1
      `;
      // D-061: linked trainer profile (trainer-only logins and trainer + admin accounts).
      const trainerRows = await sql<
        {
          id: string;
          name: string;
          role_title: string | null;
          specializations: unknown;
          bio: string | null;
          photo_url: string | null;
          email: string | null;
          verified: boolean;
          active: boolean;
        }[]
      >`
        select id, name, role_title, specializations, bio, photo_url, email, verified, active
        from public.trainers
        where user_id = ${user.id}
           or (user_id is null and ${user.email || ''} <> '' and lower(email) = lower(${user.email || ''}))
        order by (user_id = ${user.id}) desc
        limit 1
      `;
      const trainer = trainerRows[0]
        ? {
            ...trainerRows[0],
            specializations: Array.isArray(trainerRows[0].specializations) ? (trainerRows[0].specializations as string[]) : [],
          }
        : null;
      const isTrainerOnly = user.accountKind === 'trainer';
      const memberships = await sql`
        select m.id, m.plan_id, m.status, m.start_date::text, m.expiry_date::text, m.auto_renew, m.price_paid_inr,
               (m.razorpay_subscription_id is not null and coalesce(m.subscription_status, '') not in ('cancelled', 'completed', 'halted')) as has_subscription,
               m.subscription_status, m.cancelled_at::text,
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
      const plans = isTrainerOnly
        ? []
        : await sql`
            select id, slug, name, description, duration_months, price_inr, features, pt_included, sort_order
            from public.membership_plans
            where active = true and terms_status = 'VERIFIED' and price_inr is not null and duration_months is not null
              and (publish_at is null or publish_at <= now())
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
          photo_url: user.photoUrl,
        },
        photo_url: profiles[0]?.photo_url || user.photoUrl || null,
        account_kind: user.accountKind,
        is_trainer: user.isTrainer || Boolean(trainer),
        trainer,
        memberships: isTrainerOnly ? [] : memberships,
        payments: isTrainerOnly ? [] : payments,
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
      const roleForProfile = user.accountKind === 'trainer' ? 'trainer' : user.role;
      await sql`insert into public.profiles (id, email, full_name, phone, role)
                values (${user.id}, ${user.email}, ${parsed.data.full_name}, ${parsed.data.phone}, ${roleForProfile})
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
      if (user.accountKind === 'trainer') {
        return json({ ok: false, code: 'not_member', error: 'Trainer logins do not have a membership. Contact the gym desk for membership help.' }, 403);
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
          publish_at: Date | null;
        }[]
      >`
        select id, slug, name, duration_months, price_inr, active, terms_status, valid_from::text, valid_to::text, publish_at
        from public.membership_plans where id = ${parsed.data.plan_id} limit 1`;
      const plan = plans[0];
      const today = istDate(new Date());
      const available =
        plan &&
        plan.active &&
        plan.terms_status === 'VERIFIED' &&
        plan.price_inr !== null &&
        plan.duration_months !== null &&
        (!plan.valid_from || plan.valid_from <= today) &&
        (!plan.valid_to || plan.valid_to >= today) &&
        (!plan.publish_at || new Date(plan.publish_at).getTime() <= Date.now());
      if (!plan || !available) {
        return json({ ok: false, code: 'plan_unavailable', error: 'This plan is not open right now. Please call the gym desk.' }, 404);
      }
      if (getPaymentsMode() !== 'disabled') {
        // D-066: an active member cannot start a second online purchase. A new plan / renewal can be
        // bought online only after the current membership expires; until then the gym desk handles changes.
        const activeRows = await sql<{ id: string; status: string; expiry_date: string | null }[]>`
          select id, status, expiry_date::text as expiry_date from public.memberships
          where user_id = ${user.id} and status in ('active', 'expiring')
            and (expiry_date is null or expiry_date >= ${today})
          order by expiry_date desc nulls first limit 1`;
        const active = activeRows[0] ?? null;
        if (active && isActiveMembership(active, today)) {
          return json({
            ok: true,
            blocked_active: true,
            active_until: active.expiry_date ?? undefined,
            message: activeMembershipMessage(active.expiry_date),
          });
        }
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

    if (action === 'cancel-subscription') {
      // D-045: stop future autopay charges. The mandate is cancelled at cycle end, so the member keeps every day they paid for.
      const rows = await sql<
        { id: string; razorpay_subscription_id: string; subscription_status: string | null }[]
      >`
        select id, razorpay_subscription_id, subscription_status from public.memberships
        where user_id = ${user.id} and razorpay_subscription_id is not null
          and coalesce(subscription_status, '') not in ('cancelled', 'completed', 'halted')
        order by created_at desc limit 1
      `;
      const m = rows[0];
      if (!m) {
        return json({ ok: false, code: 'no_subscription', error: 'There is no active auto-pay mandate on your account.' }, 404);
      }
      if (m.subscription_status !== 'cancel_at_cycle_end') {
        try {
          await cancelRazorpaySubscription(m.razorpay_subscription_id, true);
        } catch (err) {
          // Already cancelled / never authorised on Razorpay's side: fine, just sync our record.
          // Anything else (5xx, validation, rate limit): do not lie to the member.
          if (!isSubscriptionAlreadyStoppedError(err)) {
            console.error('[api/account] cancel-subscription failed:', err instanceof Error ? err.message : err);
            return json(
              { ok: false, error: 'Could not reach the payment gateway right now. Please try again in a minute or call the gym.' },
              502,
            );
          }
        }
        await sql`update public.memberships set auto_renew = false, subscription_status = 'cancel_at_cycle_end', updated_at = now()
                  where id = ${m.id}`;
        await sql`insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
          values (${user.id}, ${user.email}, 'membership.autopay_cancelled', 'memberships', ${m.id},
                  ${sql.json({ subscription_id: m.razorpay_subscription_id, at_cycle_end: true } as never)})`;
      }
      return json({
        ok: true,
        message:
          'Auto-pay cancelled. No further payments will be taken and your membership stays active until the end of the period you have already paid for.',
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
