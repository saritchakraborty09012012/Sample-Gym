import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { requireUser } from '@/lib/auth';
import { getPaymentsMode, cancelRazorpaySubscription } from '@/lib/payments';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const cancelSchema = z.object({ membership_id: z.string().uuid() });
const renewSchema = z.object({ membership_id: z.string().uuid() });
const profileSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}$/, 'Enter a valid 10-digit Indian mobile number')
    .transform((v) => v.replace(/[\s-]/g, '')),
});

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const ip = clientIp(req);
  const rl = rateLimit(`account:${ip}`, 60, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  const { action } = await ctx.params;
  const user = await requireUser(req);
  if (!user) return json({ ok: false, error: 'Please sign in to continue.' }, 401);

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
      const profiles = await sql<{ id: string; email: string | null; full_name: string | null; phone: string | null; role: string }[]>`
        select id, email, full_name, phone, role from public.profiles where id = ${user.id} limit 1
      `;
      const memberships = await sql`
        select m.id, m.status, m.start_date::text, m.expiry_date::text, m.auto_renew, m.price_paid_inr,
               m.razorpay_subscription_id is not null as has_subscription, m.cancelled_at::text,
               mp.name as plan_name, mp.slug as plan_slug, mp.duration_months, m.created_at::text
        from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id
        where m.user_id = ${user.id}
        order by m.created_at desc
      `;
      const payments = await sql`
        select p.id, p.amount_inr, p.status, p.gateway, p.method, p.razorpay_payment_id, p.created_at::text,
               p.verified_at::text, mp.name as plan_name, m.id as membership_id
        from public.payments p
        left join public.membership_plans mp on mp.id = p.plan_id
        left join public.memberships m on m.id = p.membership_id
        where p.membership_id in (select id from public.memberships where user_id = ${user.id})
        order by p.created_at desc
      `;
      return json({
        ok: true,
        profile: profiles[0] || { id: user.id, email: user.email, full_name: user.full_name, phone: user.phone, role: user.role },
        memberships,
        payments,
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

    if (action === 'cancel' || action === 'renew') {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return json({ ok: false, error: 'Invalid request body' }, 400);
      }
      const parsed = (action === 'cancel' ? cancelSchema : renewSchema).safeParse(body);
      if (!parsed.success) return json({ ok: false, error: 'Invalid membership' }, 400);
      const rows = await sql<
        {
          id: string;
          status: string;
          auto_renew: boolean;
          razorpay_subscription_id: string | null;
          plan_id: string | null;
          plan_slug: string | null;
          plan_active: boolean | null;
          terms_status: string | null;
        }[]
      >`
        select m.id, m.status, m.auto_renew, m.razorpay_subscription_id, m.plan_id,
               mp.slug as plan_slug, mp.active as plan_active, mp.terms_status
        from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id
        where m.id = ${parsed.data.membership_id} and m.user_id = ${user.id} limit 1
      `;
      const m = rows[0];
      if (!m) return json({ ok: false, error: 'Membership not found' }, 404);

      if (action === 'renew') {
        if (getPaymentsMode() === 'disabled') {
          return json(
            { ok: false, code: 'payments_disabled', error: 'Online renewal is not enabled yet. Please call or WhatsApp the gym to renew.' },
            409,
          );
        }
        if (!m.plan_slug || !m.plan_active || m.terms_status !== 'VERIFIED') {
          return json({ ok: false, code: 'plan_unavailable', error: 'This plan is not open for online renewal right now.' }, 409);
        }
        return json({ ok: true, redirect: `/checkout?plan=${encodeURIComponent(m.plan_slug)}` });
      }

      if (m.status === 'pending_payment') {
        await sql`update public.memberships set status = 'cancelled', auto_renew = false, cancelled_at = now(), updated_at = now()
                  where id = ${m.id}`;
      } else if (m.status === 'active' || m.status === 'expiring') {
        if (m.razorpay_subscription_id && getPaymentsMode() === 'razorpay') {
          try {
            await cancelRazorpaySubscription(m.razorpay_subscription_id, true);
          } catch (err) {
            console.error('[account/cancel] gateway', err);
            return json({ ok: false, error: 'Could not cancel the subscription with the payment gateway. Please contact the gym.' }, 502);
          }
        }
        await sql`update public.memberships set auto_renew = false, cancelled_at = coalesce(cancelled_at, now()), updated_at = now()
                  where id = ${m.id}`;
      } else {
        return json({ ok: false, error: 'This membership cannot be cancelled.' }, 409);
      }
      await sql`insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
        values (${user.id}, ${user.email}, 'membership.cancel_requested', 'memberships', ${m.id}, ${sql.json({ by: 'member' } as never)})`;
      return json({ ok: true, renewed: false, cancelled: true });
    }

    return json({ ok: false, error: 'Unknown action' }, 404);
  } catch (err) {
    console.error('[api/account]', err);
    return json({ ok: false, error: 'Something went wrong. Please try again.' }, 500);
  }
}
