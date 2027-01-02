import { z } from 'zod';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSql } from '@/lib/db';
import { json, configStatus } from '@/lib/http';
import { SITE_URL } from '@/lib/site-url';
import { adminGate, type AdminUser } from '@/lib/auth';
import {
  hasAdminPermission,
  expandAdminPermissions,
  DEFAULT_ADMIN_PERMISSIONS,
  type AdminPermission,
} from '@/lib/admin-permissions';
import {
  adminLeadUpdateSchema,
  adminMembershipUpdateSchema,
  adminPlanUpdateSchema,
  adminOfferUpdateSchema,
  adminAddSchema,
  adminUpdateSchema,
  trainerSchema,
  siteUpdateSchema,
  memberActionSchema,
  offlinePaymentSchema,
} from '@/lib/validation';
import {
  autopayPeriodForMonths,
  cancelRazorpaySubscription,
  getPaymentsMode,
  isSubscriptionAlreadyStoppedError,
  razorpayRefund,
} from '@/lib/payments';
import { addMonths, isoDate, newMockId } from '@/lib/fulfillment';
import { toCsv } from '@/lib/csv';
import { normalizeEmail } from '@/lib/account-rules';

export const dynamic = 'force-dynamic';

const trialUpdateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['requested', 'confirmed', 'attended', 'cancelled']),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
const enquiryUpdateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['new', 'in_progress', 'resolved', 'closed']),
});
const gallerySchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  title: z.string().trim().min(2).max(160),
  alt_text: z.string().trim().min(5).max(400),
  image_url: z.string().trim().min(3).max(500),
  category: z.string().trim().max(60).optional().or(z.literal('')),
  credit: z.string().trim().max(200).optional().or(z.literal('')),
  approved: z.boolean(),
  sort_order: z.number().int().min(0).max(999).optional(),
});

function can(user: AdminUser, ...perms: AdminPermission[]) {
  return perms.every((p) => hasAdminPermission(user.admin, p));
}
function denied() {
  return json({ ok: false, error: 'Your admin account does not have permission for this action.' }, 403);
}
function adminInfo(user: AdminUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.full_name,
    photo_url: user.photoUrl || null,
    is_super_admin: user.admin.is_super_admin,
    permissions: user.admin.permissions,
  };
}
function serviceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function isUniqueViolation(err: unknown) {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === '23505');
}
function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}
function sameList(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

const EXPORT_PERMISSIONS: Record<string, { label: string; perms: AdminPermission[] }> = {
  leads: { label: 'leads', perms: ['exports.download', 'leads.view'] },
  trials: { label: 'trials', perms: ['exports.download', 'trials.view'] },
  enquiries: { label: 'enquiries', perms: ['exports.download', 'enquiries.view'] },
  members: { label: 'members', perms: ['exports.download', 'memberships.view'] },
  memberships: { label: 'memberships', perms: ['exports.download', 'memberships.view'] },
  payments: { label: 'payments', perms: ['exports.download', 'payments.view'] },
  plans: { label: 'plans', perms: ['exports.download', 'plans.view'] },
  offers: { label: 'offers', perms: ['exports.download', 'offers.view'] },
  trainers: { label: 'trainers', perms: ['exports.download', 'trainers.view'] },
  gallery: { label: 'gallery', perms: ['exports.download', 'gallery.view'] },
  updates: { label: 'updates', perms: ['exports.download', 'updates.view'] },
  admins: { label: 'admins', perms: ['exports.download', 'admins.view'] },
  audit: { label: 'audit', perms: ['exports.download', 'audit.view'] },
};

export async function GET(req: Request, ctx: { params: Promise<{ resource: string }> }) {
  const gate = await adminGate(req);
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);
  const admin = gate.user;
  const { resource } = await ctx.params;
  const url = new URL(req.url);
  const sql = getSql();

  try {
    switch (resource) {
      case 'me':
        return json({ ok: true, admin: adminInfo(admin), config: configStatus() });
      case 'overview': {
        if (!can(admin, 'dashboard.view')) return denied();
        const [counts] = await sql`
          select
            (select count(*)::int from public.leads) as leads,
            (select count(*)::int from public.leads where status = 'new') as new_leads,
            (select count(*)::int from public.trials) as trials,
            (select count(*)::int from public.trials where status = 'requested') as requested_trials,
            (select count(*)::int from public.enquiries) as enquiries,
            (select count(*)::int from public.enquiries where status = 'new') as new_enquiries,
            (select count(*)::int from public.memberships where status = 'active') as active_members,
            (select count(*)::int from public.memberships where status in ('active','expiring')) as active_members_incl_expiring,
            (select coalesce(sum(amount_inr), 0)::int from public.payments where status = 'captured') as revenue_inr,
            (select count(*)::int from public.memberships where status = 'expiring' or (status = 'active' and expiry_date <= current_date + 7)) as expiring_soon,
            (select count(*)::int from public.site_updates) as updates
        `;
        const recent_leads = can(admin, 'leads.view')
          ? await sql`select id, name, phone, goal, source, status, created_at::text from public.leads order by created_at desc limit 8`
          : [];
        const recent_payments = can(admin, 'payments.view')
          ? await sql`
              select p.id, p.amount_inr, p.status, p.gateway, p.created_at::text, m.member_name
              from public.payments p left join public.memberships m on m.id = p.membership_id
              order by p.created_at desc limit 8`
          : [];
        return json({
          ok: true,
          admin: adminInfo(admin),
          config: configStatus(),
          counts,
          recent_leads,
          recent_payments,
          can_view: {
            leads: can(admin, 'leads.view'),
            payments: can(admin, 'payments.view'),
          },
        });
      }
      case 'leads': {
        if (!can(admin, 'leads.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, name, phone, email, goal, source, utm_source, utm_medium, utm_campaign, fbclid, consent, status, trial_status, notes, created_at::text, updated_at::text from public.leads order by created_at desc limit 1000`,
        });
      }
      case 'trials': {
        if (!can(admin, 'trials.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, lead_id, name, phone, email, preferred_date::text, preferred_slot, interest, consent, status, notes, created_at::text, updated_at::text from public.trials order by created_at desc limit 1000`,
        });
      }
      case 'enquiries': {
        if (!can(admin, 'enquiries.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, name, phone, email, topic, message, source, consent, status, created_at::text, updated_at::text from public.enquiries order by created_at desc limit 1000`,
        });
      }
      case 'plans': {
        if (!can(admin, 'plans.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, seats_sold, valid_from::text, valid_to::text, auto_renew, active, terms_status, terms_notes, sort_order, publish_at::text from public.membership_plans order by sort_order asc, created_at asc`,
        });
      }
      case 'offers': {
        if (!can(admin, 'offers.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, slug, title, description, price_inr, duration_months, inclusions, terms_notes, valid_from::text, valid_to::text, active, terms_status, publish_at::text, created_at::text from public.offers order by created_at desc`,
        });
      }
      case 'members': {
        if (!can(admin, 'memberships.view')) return denied();
        try {
          await sql`select public.t3_purge_removed_accounts()`;
        } catch (err) {
          console.warn('[api/admin members] purge skipped:', err instanceof Error ? err.message : err);
        }
        return json({
          ok: true,
          rows: await sql`
            select r.id, r.email, r.full_name, r.phone, r.photo_url, r.date_of_birth::text, r.status, r.user_id, r.added_by_email,
                   r.claimed_at::text, r.removed_at::text, r.removed_by_email, r.restore_until::text, r.created_at::text,
                   lm.plan_name, lm.membership_status, lm.expiry_date::text as expiry_date
            from public.account_registry r
            left join lateral (
              select mp.name as plan_name, m.status as membership_status, m.expiry_date
              from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id
              where (r.user_id is not null and m.user_id = r.user_id)
                 or (r.user_id is null and lower(m.member_email) = r.email)
              order by (m.status in ('active', 'expiring')) desc, m.created_at desc
              limit 1
            ) lm on true
            where r.kind = 'member'
            order by (r.status = 'removed') asc, r.created_at desc
            limit 1000`,
        });
      }
      case 'memberships': {
        if (!can(admin, 'memberships.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select m.id, m.user_id, m.member_name, m.member_phone, m.member_email, m.status, m.start_date::text, m.expiry_date::text, m.auto_renew, m.price_paid_inr, m.cancelled_at::text, m.created_at::text, m.updated_at::text, mp.name as plan_name, mp.slug as plan_slug, rp.name as requested_plan_name, (select p.status from public.payments p where p.membership_id = m.id order by p.created_at desc limit 1) as last_payment_status from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id left join public.membership_plans rp on rp.id = m.requested_plan_id order by m.created_at desc limit 1000`,
        });
      }
      case 'payments': {
        if (!can(admin, 'payments.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select p.id, p.amount_inr, p.currency, p.status, p.gateway, p.payment_mode, p.razorpay_order_id, p.razorpay_payment_id, p.method, p.payment_mode, p.paid_at::text, p.recorded_by_email, p.reference_note, p.failure_reason, p.refund_id, p.refund_reason, p.refund_amount_paise, p.refund_needs_manual, p.refund_last_error, p.refund_attempts, p.created_at::text, p.verified_at::text, m.member_name, m.member_phone, m.member_email, mp.name as plan_name, p.membership_id from public.payments p left join public.memberships m on m.id = p.membership_id left join public.membership_plans mp on mp.id = p.plan_id order by coalesce(p.paid_at, p.created_at) desc limit 1000`,
        });
      }
      case 'trainers': {
        if (!can(admin, 'trainers.view')) return denied();
        return json({
          ok: true,
          rows: await sql`
            select t.id, t.name, t.role_title, t.specializations, t.bio, t.photo_url, t.email, t.user_id,
                   t.verified, t.active, t.sort_order, t.created_at::text,
                   ar.status as admin_status, ar.is_super_admin as admin_is_super, ar.permissions as admin_permissions
            from public.trainers t
            left join public.account_registry ar on lower(ar.email) = lower(t.email) and ar.kind = 'admin' and ar.status in ('pending', 'active')
            order by t.sort_order asc, t.created_at asc`,
        });
      }
      case 'gallery': {
        if (!can(admin, 'gallery.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, title, alt_text, image_url, category, credit, approved, sort_order, created_at::text from public.gallery_media order by sort_order asc, created_at asc`,
        });
      }
      case 'updates': {
        if (!can(admin, 'updates.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, title, body, image_url, link_url, link_label, display_mode, active, pinned, priority, dismissible, starts_at::text, ends_at::text, created_by_email, created_at::text, updated_at::text from public.site_updates order by pinned desc, priority desc, created_at desc`,
        });
      }
      case 'admins': {
        if (!can(admin, 'admins.view')) return denied();
        const raw = await sql<
          {
            id: string;
            user_id: string | null;
            email: string;
            full_name: string | null;
            status: string;
            claimed_at: string | null;
            created_at: string;
            is_super_admin: boolean;
            permissions: unknown;
            photo_url: string | null;
          }[]
        >`
          select id, user_id, email, full_name, photo_url, status, claimed_at::text, created_at::text, is_super_admin, permissions
          from public.account_registry
          where kind = 'admin' and status in ('pending', 'active')
          order by is_super_admin desc, created_at asc
        `;
        const rows = raw.map((r) => {
          const is_super_admin = Boolean(r.is_super_admin);
          return {
            id: r.id,
            user_id: r.user_id,
            email: r.email,
            full_name: r.full_name,
            photo_url: r.photo_url,
            status: r.status,
            created_at: r.created_at,
            claimed_at: r.claimed_at,
            is_super_admin,
            permissions: is_super_admin ? [] : expandAdminPermissions(r.permissions),
          };
        });
        return json({ ok: true, rows, me: { id: admin.id, is_super_admin: admin.admin.is_super_admin } });
      }
      case 'audit': {
        if (!can(admin, 'audit.view')) return denied();
        const rows = await sql`select id, actor_email, action, entity, entity_id, details, created_at::text from public.audit_logs order by created_at desc limit 500`;
        const webhooks = await sql`select id, provider, event_id, event_type, processed_at::text from public.webhook_events order by processed_at desc limit 500`;
        return json({ ok: true, rows, webhooks });
      }
      case 'webhooks': {
        if (!can(admin, 'audit.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, provider, event_id, event_type, processed_at::text from public.webhook_events order by processed_at desc limit 500`,
        });
      }
      case 'export': {
        const type = url.searchParams.get('type') || 'leads';
        const meta = EXPORT_PERMISSIONS[type];
        if (!meta) return json({ ok: false, error: 'Unknown export type' }, 400);
        if (!can(admin, ...meta.perms)) return denied();
        let rows: Record<string, unknown>[] = [];
        if (type === 'leads') rows = await sql`select id, name, phone, email, goal, source, utm_source, utm_medium, utm_campaign, status, trial_status, notes, consent, created_at::text from public.leads order by created_at desc`;
        else if (type === 'trials') rows = await sql`select id, name, phone, email, preferred_date::text, preferred_slot, interest, status, notes, created_at::text from public.trials order by created_at desc`;
        else if (type === 'enquiries') rows = await sql`select id, name, phone, email, topic, message, status, created_at::text from public.enquiries order by created_at desc`;
        else if (type === 'members') rows = await sql`select r.email, r.full_name, r.phone, r.date_of_birth::text, r.status, r.added_by_email, r.claimed_at::text, r.removed_at::text, r.restore_until::text, r.created_at::text from public.account_registry r where r.kind = 'member' order by r.created_at desc`;
        else if (type === 'memberships') rows = await sql`select m.id, m.member_name, m.member_phone, m.member_email, mp.name as plan, m.status, m.start_date::text, m.expiry_date::text, m.price_paid_inr, m.auto_renew, m.created_at::text from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id order by m.created_at desc`;
        else if (type === 'payments') rows = await sql`select p.id, m.member_name, m.member_phone, m.member_email, mp.name as plan, p.amount_inr, p.currency, p.status, p.gateway, p.payment_mode, p.method, p.paid_at::text, p.recorded_by_email, p.reference_note, p.razorpay_order_id, p.razorpay_payment_id, p.refund_reason, p.refund_needs_manual, p.created_at::text, p.verified_at::text from public.payments p left join public.memberships m on m.id = p.membership_id left join public.membership_plans mp on mp.id = p.plan_id order by coalesce(p.paid_at, p.created_at) desc`;
        else if (type === 'plans') rows = await sql`select slug, name, description, duration_months, price_inr, joining_fee_inr, pt_included, seats_total, seats_sold, active, terms_status, features, sort_order, created_at::text from public.membership_plans order by sort_order asc`;
        else if (type === 'offers') rows = await sql`select slug, title, description, price_inr, duration_months, inclusions, terms_notes, valid_from::text, valid_to::text, active, terms_status, created_at::text from public.offers order by created_at desc`;
        else if (type === 'trainers') rows = await sql`select id, name, role_title, specializations, bio, photo_url, verified, active, sort_order, created_at::text from public.trainers order by sort_order asc`;
        else if (type === 'gallery') rows = await sql`select id, title, alt_text, image_url, category, credit, approved, sort_order, created_at::text from public.gallery_media order by sort_order asc`;
        else if (type === 'updates') rows = await sql`select id, title, body, image_url, link_url, link_label, display_mode, active, pinned, priority, dismissible, starts_at::text, ends_at::text, created_by_email, created_at::text, updated_at::text from public.site_updates order by pinned desc, priority desc, created_at desc`;
        else if (type === 'admins') rows = await sql`select p.email, p.full_name, p.created_at::text, coalesce(ap.is_super_admin, false) as is_super_admin, ap.permissions from public.profiles p left join public.admin_permissions ap on ap.admin_id = p.id where p.role = 'admin' order by ap.is_super_admin desc nulls last, p.created_at asc`;
        else if (type === 'audit') rows = await sql`select actor_email, action, entity, entity_id, details, created_at::text from public.audit_logs order by created_at desc limit 5000`;
        const csv = toCsv(rows);
        return new Response(csv || '\uFEFFno rows\r\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="club-t3-${meta.label}-${new Date().toISOString().slice(0, 10)}.csv"`,
            'Cache-Control': 'no-store',
          },
        });
      }
      default:
        return json({ ok: false, error: 'Unknown resource' }, 404);
    }
  } catch (err) {
    console.error('[api/admin GET]', err);
    return json({ ok: false, error: 'Could not load admin data' }, 500);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ resource: string }> }) {
  const gate = await adminGate(req);
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);
  const admin = gate.user;
  const { resource } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const sql = getSql();

  async function audit(action: string, entity: string, entityId: string | null, details: Record<string, unknown>) {
    await sql`insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
      values (${admin.id}, ${admin.email}, ${action}, ${entity}, ${entityId}, ${sql.json(details as never)})`;
  }

  /** Cancel a Razorpay mandate immediately. Returns false (and logs) when the gateway call really failed. */
  async function stopMandateImmediately(subId: string): Promise<boolean> {
    if (getPaymentsMode() !== 'razorpay') return true;
    try {
      await cancelRazorpaySubscription(subId, false);
      return true;
    } catch (err) {
      if (isSubscriptionAlreadyStoppedError(err)) return true;
      console.error('[api/admin] could not cancel mandate:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  /**
   * Stop every live autopay mandate attached to a member (used before removing / permanently deleting the
   * account). Fails loudly: if Razorpay refuses the cancel, the caller must abort without deleting anything.
   */
  async function stopLiveMandatesFor(
    where: { userId?: string | null; email?: string | null },
    context: string,
  ): Promise<{ ok: true; stopped: number } | { ok: false; subscriptionId: string }> {
    const userId = where.userId || null;
    const email = where.email || null;
    const rows = await sql<{ id: string; razorpay_subscription_id: string }[]>`
      select id, razorpay_subscription_id from public.memberships
      where razorpay_subscription_id is not null
        and coalesce(subscription_status, '') not in ('cancelled', 'completed', 'halted')
        and (
          (${userId}::uuid is not null and user_id = ${userId}::uuid)
          or (${email}::text is not null and user_id is null and lower(member_email) = lower(${email}::text))
        )
    `;
    for (const r of rows) {
      const ok = await stopMandateImmediately(r.razorpay_subscription_id);
      if (!ok) return { ok: false, subscriptionId: r.razorpay_subscription_id };
    }
    for (const r of rows) {
      await sql`update public.memberships set subscription_status = 'cancelled', auto_renew = false, updated_at = now()
                where id = ${r.id}`;
    }
    if (rows.length) {
      await audit('member.autopay_stopped', 'memberships', userId, {
        context,
        subscription_ids: rows.map((r) => r.razorpay_subscription_id),
      });
    }
    return { ok: true, stopped: rows.length };
  }

  try {
    switch (resource) {
      case 'leads': {
        if (!can(admin, 'leads.edit')) return denied();
        const parsed = z.object({ id: z.string().uuid() }).and(adminLeadUpdateSchema).safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid input' }, 400);
        const d = parsed.data;
        const rows = await sql`
          update public.leads set status = ${d.status},
            trial_status = coalesce(${d.trial_status ?? null}, trial_status),
            notes = coalesce(${d.notes ?? null}, notes), updated_at = now()
          where id = ${d.id} returning id, status, trial_status, notes`;
        if (!rows[0]) return json({ ok: false, error: 'Lead not found' }, 404);
        await audit('lead.updated', 'leads', d.id, { status: d.status, trial_status: d.trial_status ?? null });
        return json({ ok: true, row: rows[0] });
      }
      case 'trials': {
        if (!can(admin, 'trials.edit')) return denied();
        const parsed = trialUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid input' }, 400);
        const d = parsed.data;
        const rows = await sql`
          update public.trials set status = ${d.status}, notes = coalesce(${d.notes || null}, notes), updated_at = now()
          where id = ${d.id} returning id, status, notes`;
        if (!rows[0]) return json({ ok: false, error: 'Trial not found' }, 404);
        await audit('trial.updated', 'trials', d.id, { status: d.status });
        return json({ ok: true, row: rows[0] });
      }
      case 'enquiries': {
        if (!can(admin, 'enquiries.edit')) return denied();
        const parsed = enquiryUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: 'Invalid input' }, 400);
        const rows = await sql`update public.enquiries set status = ${parsed.data.status}, updated_at = now() where id = ${parsed.data.id} returning id, status`;
        if (!rows[0]) return json({ ok: false, error: 'Enquiry not found' }, 404);
        await audit('enquiry.updated', 'enquiries', parsed.data.id, { status: parsed.data.status });
        return json({ ok: true, row: rows[0] });
      }
      case 'plans': {
        if (!can(admin, 'plans.edit')) return denied();
        const parsed = adminPlanUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid plan' }, 400);
        const d = parsed.data;
        const existing = await sql<
          { id: string; price_inr: number | null; duration_months: number | null; active: boolean; terms_status: string; publish_at: Date | null }[]
        >`
          select id, price_inr, duration_months, active, terms_status, publish_at from public.membership_plans where slug = ${d.slug} limit 1`;
        const prev = existing[0];
        const nextPrice = d.price_inr === undefined ? (prev ? prev.price_inr : null) : d.price_inr;
        const nextDuration = d.duration_months === undefined ? (prev ? prev.duration_months : null) : d.duration_months;
        const nextActive = d.active === undefined ? (prev ? prev.active : false) : d.active;
        const nextTerms = d.terms_status === undefined ? (prev ? prev.terms_status : 'TERMS_PENDING') : d.terms_status;
        // D-063: scheduled public release (blank/null = publish as soon as the plan is active).
        const nextPublish =
          d.publish_at === undefined
            ? prev?.publish_at
              ? new Date(prev.publish_at).toISOString()
              : null
            : d.publish_at
              ? new Date(d.publish_at).toISOString()
              : null;
        // Integrity: a plan can only be publicly active when its price, duration and terms are confirmed.
        if (nextActive && nextTerms !== 'VERIFIED') {
          return json({ ok: false, error: 'Mark the terms as VERIFIED before making this plan active.' }, 400);
        }
        if (nextActive && nextTerms === 'VERIFIED' && (nextPrice === null || nextDuration === null)) {
          return json({ ok: false, error: 'Set a confirmed price and duration before making this plan active and verified.' }, 400);
        }
        const features = Array.isArray(d.features) ? d.features : [];
        let rows: { id: string; slug: string; name: string; active: boolean; terms_status: string; price_inr: number | null; duration_months: number | null }[];
        try {
          if (prev) {
            rows = await sql`
              update public.membership_plans set
                name = ${d.name},
                description = ${d.description || null},
                duration_months = ${nextDuration},
                price_inr = ${nextPrice},
                joining_fee_inr = ${d.joining_fee_inr ?? null},
                features = ${sql.json(features as never)},
                pt_included = ${d.pt_included ?? false},
                seats_total = ${d.seats_total ?? null},
                auto_renew = ${d.auto_renew ?? false},
                active = ${nextActive},
                terms_status = ${nextTerms},
                publish_at = ${nextPublish},
                updated_at = now()
              where slug = ${d.slug}
              returning id, slug, name, active, terms_status, price_inr, duration_months`;
          } else {
            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.slug)) {
              return json({ ok: false, error: 'Slug can use lowercase letters, numbers and hyphens only.' }, 400);
            }
            rows = await sql`
              insert into public.membership_plans
                (slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, active, terms_status, publish_at)
              values
                (${d.slug}, ${d.name}, ${d.description || null}, ${nextDuration}, ${nextPrice}, ${d.joining_fee_inr ?? null},
                 ${sql.json(features as never)}, ${d.pt_included ?? false}, ${d.seats_total ?? null}, ${nextActive}, ${nextTerms}, ${nextPublish})
              returning id, slug, name, active, terms_status, price_inr, duration_months`;
          }
        } catch (err) {
          if (isUniqueViolation(err)) return json({ ok: false, error: 'A plan with this slug already exists.' }, 409);
          throw err;
        }
        if (!rows[0]) return json({ ok: false, error: 'Plan not found' }, 404);
        // Autopay safety: a Razorpay subscription plan has a fixed amount and cadence. When the gym changes
        // the price or duration, every stale mapping for this plan is removed so autopay switches off for it
        // (one-time payments keep working) until `npm run razorpay:setup` creates fresh Razorpay plans.
        let autopayReset = false;
        const expectedAutopay = nextDuration !== null ? autopayPeriodForMonths(nextDuration) : null;
        if (prev && (prev.price_inr !== nextPrice || prev.duration_months !== nextDuration || nextActive !== prev.active)) {
          if (nextPrice === null || nextPrice <= 0 || expectedAutopay === null) {
            const deleted = await sql`delete from public.razorpay_plan_map where plan_slug = ${d.slug} returning id`;
            autopayReset = deleted.length > 0;
          } else {
            const deleted = await sql`delete from public.razorpay_plan_map where plan_slug = ${d.slug}
              and (amount_inr <> ${nextPrice} or period <> ${expectedAutopay.period} or interval_count <> ${expectedAutopay.interval})
              returning id`;
            autopayReset = deleted.length > 0;
          }
        }
        await audit(prev ? 'plan.updated' : 'plan.created', 'membership_plans', rows[0].id, {
          slug: d.slug,
          active: nextActive,
          terms_status: nextTerms,
          price_inr: nextPrice,
          duration_months: nextDuration,
          publish_at: nextPublish,
          autopay_reset: autopayReset,
        });
        return json({
          ok: true,
          row: rows[0],
          autopay_reset: autopayReset,
          message: autopayReset
            ? 'Plan saved. Auto-pay for this plan is paused until "npm run razorpay:setup" is run with the Razorpay keys.'
            : undefined,
        });
      }
      case 'offers': {
        if (!can(admin, 'offers.edit')) return denied();
        const parsed = adminOfferUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid offer' }, 400);
        const d = parsed.data;
        const active = d.active ?? false;
        const terms = d.terms_status ?? 'TERMS_PENDING';
        // D-063: scheduled public release (blank/null = publish as soon as the offer is active).
        const publishAt = d.publish_at ? new Date(d.publish_at).toISOString() : null;
        const cleanedInclusions = (d.inclusions || []).map((s) => s.trim()).filter(Boolean);
        if (active && terms !== 'VERIFIED') {
          return json({ ok: false, error: 'Mark the terms as VERIFIED before publishing an offer.' }, 400);
        }
        if (active && terms === 'VERIFIED' && (d.price_inr === null || d.price_inr === undefined || !d.duration_months)) {
          return json({ ok: false, error: 'An offer needs a confirmed price and duration before it can be published.' }, 400);
        }
        let rows: { id: string; slug: string; title: string; active: boolean; terms_status: string }[];
        try {
          if (d.id) {
            rows = await sql`
              update public.offers set
                title = ${d.title},
                description = ${d.description || null},
                price_inr = ${d.price_inr ?? null},
                duration_months = ${d.duration_months ?? null},
                inclusions = ${sql.json(cleanedInclusions as never)},
                terms_notes = ${d.terms_notes || null},
                valid_from = ${d.valid_from || null},
                valid_to = ${d.valid_to || null},
                active = ${active},
                terms_status = ${terms},
                publish_at = ${publishAt},
                updated_at = now()
              where id = ${d.id} returning id, slug, title, active, terms_status`;
          } else {
            const slug = d.slug || slugify(d.title);
            if (!slug) return json({ ok: false, error: 'Enter a slug for the offer.' }, 400);
            rows = await sql`
              insert into public.offers
                (slug, title, description, price_inr, duration_months, inclusions, terms_notes, valid_from, valid_to, active, terms_status, publish_at)
              values
                (${slug}, ${d.title}, ${d.description || null}, ${d.price_inr ?? null}, ${d.duration_months ?? null},
                 ${sql.json(cleanedInclusions as never)}, ${d.terms_notes || null}, ${d.valid_from || null}, ${d.valid_to || null}, ${active}, ${terms}, ${publishAt})
              returning id, slug, title, active, terms_status`;
          }
        } catch (err) {
          if (isUniqueViolation(err)) return json({ ok: false, error: 'An offer with this slug already exists.' }, 409);
          throw err;
        }
        if (!rows[0]) return json({ ok: false, error: 'Offer not found' }, 404);
        await audit(d.id ? 'offer.updated' : 'offer.created', 'offers', rows[0].id, { slug: rows[0].slug, active, terms_status: terms, publish_at: publishAt });
        return json({ ok: true, row: rows[0] });
      }
      case 'memberships': {
        const parsed = adminMembershipUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid input' }, 400);
        const d = parsed.data;
        if (d.action === 'refund') {
          if (!can(admin, 'payments.refund')) return denied();
        } else if (!can(admin, 'memberships.manage')) {
          return denied();
        }
        const mRows = await sql<
          {
            id: string;
            status: string;
            plan_id: string | null;
            expiry_date: string | null;
            duration_months: number | null;
            razorpay_subscription_id: string | null;
            subscription_status: string | null;
          }[]
        >`
          select m.id, m.status, m.plan_id, m.expiry_date::text, mp.duration_months,
                 m.razorpay_subscription_id, m.subscription_status
          from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id
          where m.id = ${d.id} limit 1`;
        const m = mRows[0];
        if (!m) return json({ ok: false, error: 'Membership not found' }, 404);
        // A live Razorpay mandate must be stopped at the gateway whenever the gym ends a membership or
        // refunds it - otherwise Razorpay keeps charging the member after the local status changed.
        const liveSub =
          m.razorpay_subscription_id && !['cancelled', 'completed', 'halted'].includes((m.subscription_status || '').toLowerCase())
            ? m.razorpay_subscription_id
            : null;
        const shouldStopMandate = d.action === 'expire' || d.action === 'cancel' || d.action === 'refund';
        const mandateStopped = shouldStopMandate && liveSub ? await stopMandateImmediately(liveSub) : true;
        if (shouldStopMandate && liveSub && !mandateStopped) {
          return json(
            {
              ok: false,
              error:
                'Could not cancel the auto-pay mandate at Razorpay, so nothing was changed. Please try again in a minute or cancel the subscription in the Razorpay dashboard first.',
            },
            502,
          );
        }

        if (d.action === 'activate') {
          const today = new Date();
          const expiry = addMonths(today, m.duration_months ?? 1);
          await sql`update public.memberships set status = 'active', start_date = coalesce(start_date, ${isoDate(today)}),
                    expiry_date = coalesce(expiry_date, ${isoDate(expiry)}), cancelled_at = null, updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'mark_expiring') {
          await sql`update public.memberships set status = 'expiring', updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'expire') {
          await sql`update public.memberships set status = 'expired', auto_renew = false,
                    subscription_status = case when ${liveSub !== null} then 'cancelled' else subscription_status end,
                    updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'cancel') {
          await sql`update public.memberships set status = 'cancelled', auto_renew = false, cancelled_at = now(),
                    subscription_status = case when ${liveSub !== null} then 'cancelled' else subscription_status end,
                    updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'refund') {
          const payRows = await sql<{ id: string; status: string; amount_inr: number; razorpay_payment_id: string | null; gateway: string }[]>`
            select id, status, amount_inr, razorpay_payment_id, gateway from public.payments
            where membership_id = ${d.id} and status = 'captured' order by created_at desc limit 1`;
          const pay = payRows[0];
          let refundId: string | null = null;
          let mode: string = 'no_captured_payment';
          if (pay) {
            if (pay.gateway === 'razorpay' && getPaymentsMode() === 'razorpay' && pay.razorpay_payment_id) {
              try {
                refundId = await razorpayRefund(pay.razorpay_payment_id, pay.amount_inr, { membership_id: d.id, note: d.notes || 'Admin refund' });
                mode = 'razorpay';
              } catch (err) {
                console.error('[admin refund]', err);
                if (liveSub) {
                  // The mandate was already stopped above; record that honestly so the DB matches Razorpay.
                  await sql`update public.memberships set auto_renew = false, subscription_status = 'cancelled', updated_at = now() where id = ${d.id}`;
                  await audit('membership.autopay_stopped', 'memberships', d.id, { subscription_id: liveSub, context: 'refund_aborted' });
                }
                return json(
                  {
                    ok: false,
                    error: liveSub
                      ? 'Auto-pay was cancelled, but the Razorpay refund failed. Please retry the refund from the admin panel or the Razorpay dashboard.'
                      : 'Razorpay refund failed. Nothing was changed. Please check the Razorpay dashboard and try again.',
                  },
                  502,
                );
              }
            } else {
              // Mock / offline payments: record the refund without calling a live gateway.
              refundId = newMockId('manual_refund');
              mode = pay.gateway === 'mock' ? 'mock' : 'manual';
            }
            await sql`update public.payments set status = 'refunded', refund_id = ${refundId}, refunded_at = now(), updated_at = now() where id = ${pay.id}`;
          }
          await sql`update public.memberships set status = 'refunded', auto_renew = false, cancelled_at = coalesce(cancelled_at, now()),
                    subscription_status = case when ${liveSub !== null} then 'cancelled' else subscription_status end,
                    updated_at = now() where id = ${d.id}`;
          await audit('membership.refunded', 'memberships', d.id, {
            refund_id: refundId,
            mode,
            notes: d.notes || null,
            subscription_id: liveSub,
            mandate_cancelled: Boolean(liveSub),
          });
          return json({ ok: true, refund_id: refundId, mode });
        }
        await audit(`membership.${d.action}`, 'memberships', d.id, {
          notes: d.notes || null,
          previous_status: m.status,
          subscription_id: shouldStopMandate ? liveSub : null,
          mandate_cancelled: Boolean(shouldStopMandate && liveSub),
        });
        return json({ ok: true });
      }
      case 'payments': {
        if (!can(admin, 'payments.manage')) return denied();
        const action = (body as { action?: string }).action;
        if (action !== 'record_offline') return json({ ok: false, error: 'Unknown payment action' }, 400);
        const parsed = offlinePaymentSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid payment details' }, 400);
        const d = parsed.data;
        type PlanRow = {
          id: string;
          slug: string;
          name: string;
          price_inr: number | null;
          duration_months: number | null;
          auto_renew: boolean;
        };
        const plans = d.plan_id
          ? await sql<PlanRow[]>`select id, slug, name, price_inr, duration_months, auto_renew from public.membership_plans where id = ${d.plan_id} limit 1`
          : await sql<PlanRow[]>`select id, slug, name, price_inr, duration_months, auto_renew from public.membership_plans where slug = ${d.plan_slug || ''} limit 1`;
        const plan = plans[0];
        if (!plan) return json({ ok: false, error: 'Plan not found.' }, 404);
        if (plan.price_inr === null || plan.price_inr <= 0 || plan.duration_months === null) {
          return json({ ok: false, error: 'Set a confirmed price and duration for this plan before recording a payment.' }, 400);
        }

        const memberEmail = normalizeEmail(d.member_email);
        const regRows = await sql<
          { id: string; email: string; full_name: string | null; phone: string | null; user_id: string | null; status: string }[]
        >`
          select id, email, full_name, phone, user_id, status from public.account_registry
          where email = ${memberEmail} and kind = 'member' limit 1`;
        const reg = regRows[0];
        if (!reg) return json({ ok: false, error: 'Add this member in the Members tab first, then record the payment.' }, 404);
        if (reg.status === 'removed') {
          return json({ ok: false, error: 'This member is removed. Restore the member before recording a payment.' }, 409);
        }
        const memberName = (reg.full_name || d.member_name || '').trim() || reg.email.split('@')[0];
        const memberPhone = (d.member_phone || reg.phone || '').trim();
        if (!memberPhone) {
          return json({ ok: false, error: 'This member has no mobile number on file. Add a mobile number for the member first.' }, 400);
        }

        const [{ today }] = await sql<{ today: string }[]>`select (now() at time zone 'Asia/Kolkata')::date::text as today`;
        const price = plan.price_inr;
        const months = plan.duration_months;

        const result = await sql.begin(async (tx) => {
          const existing = reg.user_id
            ? await tx<{ id: string; plan_id: string | null; status: string; start_date: string | null; expiry_date: string | null }[]>`
                select id, plan_id, status, start_date::text, expiry_date::text from public.memberships
                where user_id = ${reg.user_id} and status in ('active', 'expiring')
                order by created_at desc limit 1 for update`
            : await tx<{ id: string; plan_id: string | null; status: string; start_date: string | null; expiry_date: string | null }[]>`
                select id, plan_id, status, start_date::text, expiry_date::text from public.memberships
                where user_id is null and lower(member_email) = ${reg.email} and status in ('active', 'expiring')
                order by created_at desc limit 1 for update`;
          const current = existing[0];
          let membershipId: string;
          let kind: 'new' | 'renewal' | 'plan_change';
          if (current) {
            const samePlan = current.plan_id === plan.id;
            const base =
              samePlan && current.expiry_date && current.expiry_date >= today
                ? new Date(`${current.expiry_date}T00:00:00Z`)
                : new Date(`${today}T00:00:00Z`);
            const newExpiry = isoDate(addMonths(base, months));
            const startDate = samePlan ? null : today;
            await tx`
              update public.memberships set
                plan_id = ${plan.id},
                status = 'active',
                start_date = ${startDate ?? current.start_date},
                expiry_date = ${newExpiry},
                price_paid_inr = ${price},
                auto_renew = ${plan.auto_renew},
                cancelled_at = null,
                requested_plan_id = null,
                requested_at = null,
                member_name = ${memberName},
                member_phone = ${memberPhone},
                member_email = ${reg.email},
                user_id = coalesce(user_id, ${reg.user_id}),
                updated_at = now()
              where id = ${current.id}`;
            membershipId = current.id;
            kind = samePlan ? 'renewal' : 'plan_change';
          } else {
            const expiry = isoDate(addMonths(new Date(`${today}T00:00:00Z`), months));
            const inserted = await tx<{ id: string }[]>`
              insert into public.memberships
                (user_id, plan_id, member_name, member_phone, member_email, status, start_date, expiry_date, auto_renew, price_paid_inr)
              values
                (${reg.user_id}, ${plan.id}, ${memberName}, ${memberPhone}, ${reg.email}, 'active', ${today}, ${expiry}, ${plan.auto_renew}, ${price})
              returning id`;
            membershipId = inserted[0].id;
            kind = 'new';
          }
          const pay = await tx<{ id: string }[]>`
            insert into public.payments
              (membership_id, user_id, plan_id, amount_inr, currency, status, gateway, method, payment_mode,
               paid_at, verified_at, recorded_by, recorded_by_email, reference_note, raw_meta)
            values
              (${membershipId}, ${reg.user_id}, ${plan.id}, ${price}, 'INR', 'captured', 'offline', ${d.payment_mode}, ${d.payment_mode},
               now(), now(), ${admin.id}, ${admin.email}, ${d.reference_note || null}, ${tx.json({ source: 'admin_offline', kind } as never)})
            returning id`;
          return { paymentId: pay[0].id, membershipId, kind };
        });

        await audit('payment.offline_recorded', 'payments', result.paymentId, {
          member_email: reg.email,
          plan: plan.name,
          amount_inr: price,
          payment_mode: d.payment_mode,
          membership_id: result.membershipId,
          kind: result.kind,
        });
        return json({ ok: true, ...result });
      }
      case 'members': {
        if (!can(admin, 'memberships.manage')) return denied();
        const parsed = memberActionSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid member details' }, 400);
        const d = parsed.data;

        if (d.action === 'add') {
          if (!d.email) return json({ ok: false, error: 'Enter a valid email address.' }, 400);
          const email = normalizeEmail(d.email);
          const existing = await sql<{ id: string; kind: string; status: string }[]>`
            select id, kind, status from public.account_registry where email = ${email} limit 1`;
          if (existing[0]) {
            const e = existing[0];
            if (e.kind === 'admin') return json({ ok: false, error: 'This email already belongs to an admin account.' }, 409);
            if (e.status === 'removed') {
              return json({ ok: false, error: 'This member was removed. Restore them from the removed list within 30 days.' }, 409);
            }
            if (e.status === 'active') return json({ ok: false, error: 'This email is already an active member.' }, 409);
            return json({ ok: false, error: 'This email is already added and waiting for the member to set up their password.' }, 409);
          }
          const fullName = (d.full_name || '').trim() || null;
          const phone = (d.phone || '').trim() || null;
          // D-061: optional profile photo uploaded by the admin (copied to the profile when the member sets up their login).
          const photoUrl = (d.photo_url || '').trim() || null;
          const rows = await sql<{ id: string }[]>`
            insert into public.account_registry (email, kind, full_name, phone, photo_url, status, added_by, added_by_email)
            values (${email}, 'member', ${fullName}, ${phone}, ${photoUrl}, 'pending', ${admin.id}, ${admin.email}) returning id`;
          await audit('member.added_to_registry', 'account_registry', rows[0].id, { email, full_name: fullName, phone, has_photo: Boolean(photoUrl) });
          return json({
            ok: true,
            id: rows[0].id,
            message: `${email} added. Share /account/signup — they enter this email, then set their date of birth and password.`,
          });
        }

        if (!d.id) return json({ ok: false, error: 'Missing member id.' }, 400);
        const found = await sql<
          { id: string; email: string; status: string; user_id: string | null; restore_until: string | null }[]
        >`
          select id, email, status, user_id, restore_until::text from public.account_registry
          where id = ${d.id} and kind = 'member' limit 1`;
        const target = found[0];
        if (!target) return json({ ok: false, error: 'Member not found.' }, 404);

        if (d.action === 'set_photo') {
          // D-061: admin sets or removes the optional profile photo of a member.
          const photoUrl = (d.photo_url || '').trim() || null;
          await sql`update public.account_registry set photo_url = ${photoUrl}, updated_at = now() where id = ${target.id}`;
          if (target.user_id) {
            await sql`update public.profiles set photo_url = ${photoUrl}, updated_at = now() where id = ${target.user_id}`;
          }
          await audit(photoUrl ? 'member.photo_updated' : 'member.photo_removed', 'account_registry', target.id, {
            email: target.email,
            user_id: target.user_id,
          });
          return json({ ok: true, id: target.id, photo_url: photoUrl, message: photoUrl ? 'Profile photo saved.' : 'Profile photo removed.' });
        }

        if (d.action === 'remove') {
          if (target.status === 'removed') return json({ ok: false, error: 'This member is already removed.' }, 409);
          if (target.status === 'pending' || !target.user_id) {
            await sql`delete from public.account_registry where id = ${target.id}`;
            await audit('member.invite_cancelled', 'account_registry', target.id, { email: target.email });
            return json({ ok: true, pending_removed: true, message: `${target.email} invite removed.` });
          }
          // Stop live autopay mandates before removing the account so a removed member is never charged again.
          const autopay = await stopLiveMandatesFor({ userId: target.user_id, email: target.email }, 'member_removed');
          if (!autopay.ok) {
            return json(
              {
                ok: false,
                error:
                  'Could not cancel this member\'s auto-pay mandate at Razorpay, so the account was not removed. Please try again or cancel the subscription in the Razorpay dashboard first.',
              },
              502,
            );
          }
          const updated = await sql<{ restore_until: string }[]>`
            update public.account_registry
            set status = 'removed', removed_at = now(), removed_by = ${admin.id}, removed_by_email = ${admin.email},
                restore_until = now() + interval '30 days', updated_at = now()
            where id = ${target.id} and status = 'active'
            returning restore_until::text`;
          if (!updated[0]) return json({ ok: false, error: 'This member could not be removed. Reload and try again.' }, 409);
          await sql`
            update public.profiles
            set deleted_at = now(), removed_by_email = ${admin.email}, restore_until = now() + interval '30 days', updated_at = now()
            where id = ${target.user_id}`;
          try {
            await sql`delete from auth.sessions where user_id = ${target.user_id}`;
          } catch (err) {
            console.warn('[api/admin members remove] session revoke skipped:', err instanceof Error ? err.message : err);
          }
          await audit('member.removed', 'account_registry', target.id, {
            email: target.email,
            restore_until: updated[0].restore_until,
            user_id: target.user_id,
          });
          return json({
            ok: true,
            restore_until: updated[0].restore_until,
            message: `${target.email} removed. They can be restored within 30 days; after that they are permanently deleted.`,
          });
        }

        if (d.action === 'restore') {
          if (target.status !== 'removed') return json({ ok: false, error: 'This member is not removed.' }, 409);
          const [windowRow] = await sql<{ open: boolean }[]>`
            select (${target.restore_until}::timestamptz is not null and ${target.restore_until}::timestamptz > now()) as open`;
          if (!windowRow?.open) {
            return json({ ok: false, error: 'The 30-day restore window has passed. This member can only be permanently deleted.' }, 410);
          }
          await sql.begin(async (tx) => {
            if (target.user_id) {
              const active = await tx<{ id: string }[]>`
                select id from public.profiles where id = ${target.user_id} limit 1`;
              if (!active[0]) throw new Error('MISSING_AUTH_PROFILE');
            }
            await tx`
              update public.account_registry
              set status = 'active', removed_at = null, removed_by = null, removed_by_email = null, restore_until = null, updated_at = now()
              where id = ${target.id}`;
            if (target.user_id) {
              await tx`
                update public.profiles
                set deleted_at = null, removed_by_email = null, restore_until = null, updated_at = now()
                where id = ${target.user_id}`;
            }
          });
          await audit('member.restored', 'account_registry', target.id, { email: target.email });
          return json({ ok: true, message: `${target.email} restored. Their membership history is intact.` });
        }

        if (d.action === 'purge') {
          if (target.status !== 'removed') {
            return json({ ok: false, error: 'Remove the member first. The 30-day restore window applies before permanent deletion.' }, 409);
          }
          // Mandates are cancelled when the member is removed; this also catches any mandate restored/created later.
          const autopay = await stopLiveMandatesFor({ userId: target.user_id, email: target.email }, 'member_purged');
          if (!autopay.ok) {
            return json(
              {
                ok: false,
                error:
                  'Could not cancel this member\'s auto-pay mandate at Razorpay, so nothing was deleted. Please try again or cancel the subscription in the Razorpay dashboard first.',
              },
              502,
            );
          }
          await sql.begin(async (tx) => {
            if (target.user_id) {
              await tx`delete from public.memberships where user_id = ${target.user_id}`;
              await tx`delete from auth.users where id = ${target.user_id}`;
            }
            await tx`delete from public.account_registry where id = ${target.id}`;
            await tx`
              insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
              values (${admin.id}, ${admin.email}, 'member.purged', 'account_registry', ${target.id},
                      ${tx.json({ email: target.email, user_id: target.user_id } as never)})`;
          });
          return json({ ok: true, message: `${target.email} permanently deleted.` });
        }

        return json({ ok: false, error: 'Unknown member action.' }, 400);
      }
      case 'trainers': {
        if (!can(admin, 'trainers.edit')) return denied();
        const parsed = trainerSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid trainer' }, 400);
        const d = parsed.data;
        if (d.verified && !d.bio) return json({ ok: false, error: 'Add a short verified bio before verifying a trainer profile.' }, 400);

        // D-061: optional login email + optional "Add to admin" access.
        //   email blank                -> public trainer profile only (no login)
        //   email set, Add to admin OFF -> trainer-only login (account_registry.kind = 'trainer')
        //   email set, Add to admin ON  -> normal admin invite (account_registry.kind = 'admin'), same rules as Admins tab
        const email = normalizeEmail(d.email || '');
        const wantAdmin = Boolean(d.add_to_admin) && Boolean(email);
        if (d.add_to_admin && !email) {
          return json({ ok: false, error: 'Enter an email address to give this trainer admin access.' }, 400);
        }

        type TrainerRow = { id: string; email: string | null; user_id: string | null };
        let prev: TrainerRow | undefined;
        if (d.id) {
          const rows = await sql<TrainerRow[]>`select id, email, user_id from public.trainers where id = ${d.id} limit 1`;
          prev = rows[0];
          if (!prev) return json({ ok: false, error: 'Trainer not found' }, 404);
        }
        const prevEmail = normalizeEmail(prev?.email || '');
        if (email) {
          const dup = await sql<{ id: string }[]>`
            select id from public.trainers
            where lower(email) = ${email} and id <> ${prev?.id ?? '00000000-0000-0000-0000-000000000000'}::uuid limit 1`;
          if (dup[0]) return json({ ok: false, error: 'Another trainer profile already uses this email address.' }, 409);
        }

        type RegRow = {
          id: string;
          email: string;
          kind: string;
          status: string;
          user_id: string | null;
          is_super_admin: boolean;
          permissions: unknown;
          photo_url: string | null;
          full_name: string | null;
        };
        const registryFor = async (addr: string): Promise<RegRow | undefined> => {
          if (!addr) return undefined;
          const rows = await sql<RegRow[]>`
            select id, email, kind, status, user_id, is_super_admin, permissions, photo_url, full_name
            from public.account_registry where email = ${addr} limit 1`;
          return rows[0];
        };
        const reg = await registryFor(email);
        const prevReg = prevEmail && prevEmail !== email ? await registryFor(prevEmail) : undefined;

        // Changing / clearing the email of an existing trainer login.
        if (prevEmail !== email && prevReg) {
          if (prevReg.status === 'active' || prevReg.user_id) {
            if (prevReg.kind === 'admin') {
              return json({ ok: false, error: 'This trainer is linked to an admin account. Change their email from the Admins tab instead.' }, 409);
            }
            return json({ ok: false, error: 'This trainer has already created their login. Their sign-in email cannot be changed here.' }, 409);
          }
          if (prevReg.status === 'pending') {
            // Unclaimed invite for the old address: remove it so the old email cannot claim a login.
            await sql`delete from public.account_registry where id = ${prevReg.id}`;
            await audit('trainer.invite_moved', 'account_registry', prevReg.id, { old_email: prevReg.email, new_email: email || null, kind: prevReg.kind });
          }
        }

        if (reg && reg.status === 'removed') {
          return json({ ok: false, error: 'This email belongs to a removed account. Use a different email.' }, 409);
        }
        if (reg && reg.kind === 'member' && email) {
          return json({ ok: false, error: 'This email already belongs to a member account. Use a different email for the trainer login.' }, 409);
        }

        const actorIsSuper = admin.admin.is_super_admin;
        const actorPerms = admin.admin.permissions;
        let nextUserId: string | null = reg?.user_id ?? null;
        let accessMessage = '';
        let accessMode: 'none' | 'trainer' | 'admin' = email ? 'trainer' : 'none';
        let createdInvite = false;
        let upgradedToAdmin = false;
        let downgradedFromAdmin = false;

        if (email && reg && reg.kind === 'admin' && wantAdmin) {
          // Already an admin: keep their existing access; permissions are managed in the Admins tab.
          accessMode = 'admin';
          accessMessage = `Trainer saved. ${email} already has admin access — manage their permissions in the Admins tab.`;
        } else if (email && wantAdmin) {
          // Granting admin access (new invite or trainer -> admin upgrade): mirror the Admins tab "add" rules.
          if (!can(admin, 'admins.manage')) {
            return json({ ok: false, error: 'You need the admin-management permission to give a trainer admin access.' }, 403);
          }
          const wantSuper = Boolean(d.is_super_admin);
          if (wantSuper && !actorIsSuper) return json({ ok: false, error: 'Only a super admin can add another super admin.' }, 403);
          let perms = d.permissions === undefined ? expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS) : expandAdminPermissions(d.permissions);
          if (wantSuper) perms = [];
          if (!wantSuper && !actorIsSuper) {
            const extra = perms.filter((p) => !actorPerms.includes(p));
            if (extra.length) return json({ ok: false, error: 'You can only grant permissions your own admin account has.' }, 403);
          }
          const fullName = d.name || reg?.full_name || email.split('@')[0];
          accessMode = 'admin';
          if (reg) {
            // trainer account -> admin account (keeps the same login)
            await sql.begin(async (tx) => {
              await tx`
                update public.account_registry
                set kind = 'admin', is_super_admin = ${wantSuper}, permissions = ${tx.json(perms as never)},
                    full_name = coalesce(nullif(${fullName}, ''), full_name), email = ${email},
                    photo_url = coalesce(photo_url, ${d.photo_url || null}), updated_at = now()
                where id = ${reg.id}`;
              if (reg.user_id) {
                await tx`update public.profiles set role = 'admin', updated_at = now() where id = ${reg.user_id}`;
                await tx`
                  insert into public.admin_permissions (admin_id, is_super_admin, permissions)
                  values (${reg.user_id}, ${wantSuper}, ${tx.json(perms as never)})
                  on conflict (admin_id) do update set is_super_admin = excluded.is_super_admin, permissions = excluded.permissions, updated_at = now()`;
              }
            });
            upgradedToAdmin = true;
            accessMessage = `Trainer saved. ${email} now has admin access${reg.status === 'active' ? '' : ' — they create their password at /admin/signup'}.`;
            await audit(wantSuper ? 'admin.invite_super_added' : 'admin.invite_added', 'account_registry', reg.id, {
              email,
              is_super_admin: wantSuper,
              permissions: wantSuper ? ['*'] : perms,
              via: 'trainer_form',
              upgraded_from: 'trainer',
            });
          } else {
            const rows = await sql<{ id: string }[]>`
              insert into public.account_registry
                (email, kind, full_name, photo_url, is_super_admin, permissions, status, added_by, added_by_email)
              values
                (${email}, 'admin', ${fullName}, ${d.photo_url || null}, ${wantSuper}, ${sql.json(perms as never)}, 'pending', ${admin.id}, ${admin.email})
              returning id`;
            createdInvite = true;
            nextUserId = null;
            accessMessage = `Trainer saved. ${email} added as an admin — they can create their password at /admin/signup using this email.`;
            await audit(wantSuper ? 'admin.invite_super_added' : 'admin.invite_added', 'account_registry', rows[0].id, {
              email,
              is_super_admin: wantSuper,
              permissions: wantSuper ? ['*'] : perms,
              via: 'trainer_form',
            });
          }
        } else if (email && reg && reg.kind === 'admin' && !wantAdmin) {
          // "Add to admin" turned OFF for an existing admin: remove admin access, keep the trainer login.
          if (reg.user_id && reg.user_id === admin.id) {
            return json({ ok: false, error: 'You cannot remove your own admin access from the trainer form.' }, 400);
          }
          if (reg.is_super_admin) {
            if (!actorIsSuper) return json({ ok: false, error: 'Only a super admin can remove a super admin.' }, 403);
            if (reg.status === 'active') {
              const [{ count }] = await sql<{ count: number }[]>`
                select count(*)::int as count from public.account_registry
                where kind = 'admin' and status = 'active' and is_super_admin = true and id <> ${reg.id}`;
              if (count < 1) return json({ ok: false, error: 'You cannot remove the last super admin.' }, 400);
            }
          }
          await sql.begin(async (tx) => {
            await tx`
              update public.account_registry
              set kind = 'trainer', is_super_admin = false, permissions = '[]'::jsonb, updated_at = now()
              where id = ${reg.id}`;
            if (reg.user_id) {
              await tx`update public.profiles set role = 'trainer', updated_at = now() where id = ${reg.user_id}`;
              await tx`delete from public.admin_permissions where admin_id = ${reg.user_id}`;
            }
          });
          downgradedFromAdmin = true;
          accessMode = 'trainer';
          accessMessage = `Trainer saved. Admin access removed for ${email}; they now have a trainer-only login.`;
          await audit('admin.removed', 'account_registry', reg.id, { email, via: 'trainer_form', user_id: reg.user_id });
        } else if (email && !reg) {
          // New login invite. kind depends on the "Add to admin" checkbox.
          const rows = await sql<{ id: string }[]>`
            insert into public.account_registry
              (email, kind, full_name, photo_url, is_super_admin, permissions, status, added_by, added_by_email)
            values
              (${email}, 'trainer', ${d.name}, ${d.photo_url || null}, false, '[]'::jsonb, 'pending', ${admin.id}, ${admin.email})
            returning id`;
          createdInvite = true;
          nextUserId = null;
          accessMessage = `Trainer saved. ${email} can create a trainer login at /trainer using this email.`;
          await audit('trainer.invite_added', 'account_registry', rows[0].id, { email, via: 'trainer_form' });
        } else if (email && reg) {
          // Existing trainer-only login (pending or active): link it.
          accessMode = 'trainer';
          accessMessage =
            reg.status === 'active'
              ? `Trainer saved. ${email} can sign in at /trainer.`
              : `Trainer saved. ${email} can create a trainer login at /trainer using this email.`;
        }

        if (prev) {
          const updated = await sql`
            update public.trainers set name = ${d.name}, role_title = ${d.role_title || null},
              specializations = ${sql.json((d.specializations || []) as never)}, bio = ${d.bio || null},
              photo_url = ${d.photo_url || null}, verified = ${d.verified}, active = ${d.active},
              sort_order = ${d.sort_order ?? 0}, email = ${email || null}, user_id = ${nextUserId}, updated_at = now()
            where id = ${prev.id} returning id`;
          if (!updated[0]) return json({ ok: false, error: 'Trainer not found' }, 404);
          await audit('trainer.updated', 'trainers', prev.id, {
            verified: d.verified,
            active: d.active,
            email: email || null,
            access: accessMode,
            upgraded_to_admin: upgradedToAdmin,
            downgraded_from_admin: downgradedFromAdmin,
          });
          return json({
            ok: true,
            id: prev.id,
            access: accessMode,
            admin_changed: upgradedToAdmin || downgradedFromAdmin || createdInvite,
            message: accessMessage || 'Trainer saved.',
          });
        }
        const rows = await sql<{ id: string }[]>`
          insert into public.trainers (name, role_title, specializations, bio, photo_url, verified, active, sort_order, email, user_id)
          values (${d.name}, ${d.role_title || null}, ${sql.json((d.specializations || []) as never)}, ${d.bio || null},
                  ${d.photo_url || null}, ${d.verified}, ${d.active}, ${d.sort_order ?? 0}, ${email || null}, ${nextUserId}) returning id`;
        await audit('trainer.created', 'trainers', rows[0].id, {
          verified: d.verified,
          active: d.active,
          email: email || null,
          access: accessMode,
          added_as_admin: wantAdmin,
        });
        return json({ ok: true, id: rows[0].id, access: accessMode, message: accessMessage || 'Trainer saved.' });
      }
      case 'gallery': {
        if (!can(admin, 'gallery.edit')) return denied();
        if (typeof (body as { action?: string }).action === 'string' && (body as { action?: string }).action === 'delete') {
          const id = z.string().uuid().safeParse((body as { id?: string }).id);
          if (!id.success) return json({ ok: false, error: 'Invalid image id' }, 400);
          await sql`delete from public.gallery_media where id = ${id.data}`;
          await audit('gallery.deleted', 'gallery_media', id.data, {});
          return json({ ok: true });
        }
        const parsed = gallerySchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid gallery item' }, 400);
        const d = parsed.data;
        if (d.id) {
          const rows = await sql`
            update public.gallery_media set title = ${d.title}, alt_text = ${d.alt_text}, image_url = ${d.image_url},
              category = ${d.category || null}, credit = ${d.credit || null}, approved = ${d.approved}, sort_order = ${d.sort_order ?? 0}
            where id = ${d.id} returning id`;
          if (!rows[0]) return json({ ok: false, error: 'Gallery item not found' }, 404);
          await audit('gallery.updated', 'gallery_media', d.id, { approved: d.approved });
          return json({ ok: true, id: d.id });
        }
        const rows = await sql<{ id: string }[]>`
          insert into public.gallery_media (title, alt_text, image_url, category, credit, approved, sort_order)
          values (${d.title}, ${d.alt_text}, ${d.image_url}, ${d.category || null}, ${d.credit || null}, ${d.approved}, ${d.sort_order ?? 0}) returning id`;
        await audit('gallery.created', 'gallery_media', rows[0].id, { approved: d.approved });
        return json({ ok: true, id: rows[0].id });
      }
      case 'updates': {
        if (!can(admin, 'updates.edit')) return denied();
        const action = (body as { action?: string }).action;
        if (action === 'delete') {
          const id = z.string().uuid().safeParse((body as { id?: string }).id);
          if (!id.success) return json({ ok: false, error: 'Invalid update id' }, 400);
          const rows = await sql`delete from public.site_updates where id = ${id.data} returning id, title`;
          if (!rows[0]) return json({ ok: false, error: 'Update not found' }, 404);
          await audit('update.deleted', 'site_updates', id.data, { title: rows[0].title });
          return json({ ok: true });
        }
        const parsed = siteUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid update' }, 400);
        const d = parsed.data;
        const starts = d.starts_at ? new Date(d.starts_at).toISOString() : null;
        const ends = d.ends_at ? new Date(d.ends_at).toISOString() : null;
        let rows: { id: string; title: string; active: boolean; display_mode: string }[];
        if (d.id) {
          rows = await sql`
            update public.site_updates set
              title = ${d.title}, body = ${d.body}, image_url = ${d.image_url || null},
              link_url = ${d.link_url || null}, link_label = ${d.link_url ? d.link_label || null : null},
              display_mode = ${d.display_mode}, active = ${d.active}, pinned = ${d.pinned},
              priority = ${d.priority}, dismissible = ${d.dismissible}, starts_at = ${starts}, ends_at = ${ends},
              updated_at = now()
            where id = ${d.id} returning id, title, active, display_mode`;
        } else {
          rows = await sql`
            insert into public.site_updates
              (title, body, image_url, link_url, link_label, display_mode, active, pinned, priority, dismissible, starts_at, ends_at, created_by, created_by_email)
            values
              (${d.title}, ${d.body}, ${d.image_url || null}, ${d.link_url || null}, ${d.link_url ? d.link_label || null : null},
               ${d.display_mode}, ${d.active}, ${d.pinned}, ${d.priority}, ${d.dismissible}, ${starts}, ${ends},
               ${admin.id}, ${admin.email})
            returning id, title, active, display_mode`;
        }
        if (!rows[0]) return json({ ok: false, error: 'Update not found' }, 404);
        await audit(d.id ? 'update.updated' : 'update.created', 'site_updates', rows[0].id, {
          title: d.title,
          active: d.active,
          display_mode: d.display_mode,
          starts_at: starts,
          ends_at: ends,
        });
        return json({ ok: true, row: rows[0] });
      }
      case 'admins': {
        if (!can(admin, 'admins.manage')) return denied();
        const action = (body as { action?: string }).action;
        const supabase = serviceSupabase();
        const actorIsSuper = admin.admin.is_super_admin;
        const actorPerms = admin.admin.permissions;

        type AdminRegistryRow = {
          id: string;
          user_id: string | null;
          email: string;
          full_name: string | null;
          status: string;
          is_super_admin: boolean;
          permissions: unknown;
        };
        async function findRegistry(id: string): Promise<AdminRegistryRow | undefined> {
          const rows = await sql<AdminRegistryRow[]>`
            select id, user_id, email, full_name, status, is_super_admin, permissions
            from public.account_registry where id = ${id} and kind = 'admin' limit 1`;
          return rows[0];
        }

        if (action === 'add') {
          const parsed = adminAddSchema.safeParse(body);
          if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid admin details' }, 400);
          const d = parsed.data;
          const wantSuper = Boolean(d.is_super_admin);
          if (wantSuper && !actorIsSuper) {
            return json({ ok: false, error: 'Only a super admin can add another super admin.' }, 403);
          }
          let perms = d.permissions === undefined ? expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS) : expandAdminPermissions(d.permissions);
          if (wantSuper) perms = [];
          if (!wantSuper && !actorIsSuper) {
            const extra = perms.filter((p) => !actorPerms.includes(p));
            if (extra.length) return json({ ok: false, error: 'You can only grant permissions your own admin account has.' }, 403);
          }
          const email = normalizeEmail(d.email);
          const existing = await sql<{ id: string; kind: string; status: string }[]>`
            select id, kind, status from public.account_registry where email = ${email} limit 1`;
          if (existing[0]) {
            if (existing[0].kind === 'admin') {
              return json({ ok: false, error: 'This email is already added as an admin. Edit their access instead.' }, 409);
            }
            return json({ ok: false, error: 'This email already belongs to a member account. Use a different email for the admin.' }, 409);
          }
          const fullName = (d.full_name || '').trim() || email.split('@')[0];
          const rows = await sql<{ id: string }[]>`
            insert into public.account_registry (email, kind, full_name, is_super_admin, permissions, status, added_by, added_by_email)
            values (${email}, 'admin', ${fullName}, ${wantSuper}, ${sql.json(perms as never)}, 'pending', ${admin.id}, ${admin.email})
            returning id`;
          await audit(wantSuper ? 'admin.invite_super_added' : 'admin.invite_added', 'account_registry', rows[0].id, {
            email,
            is_super_admin: wantSuper,
            permissions: wantSuper ? ['*'] : perms,
          });
          return json({
            ok: true,
            id: rows[0].id,
            message: `${email} added. They can now create their password at /admin/signup using this email.`,
          });
        }

        if (action === 'update') {
          const parsed = adminUpdateSchema.safeParse(body);
          if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid admin details' }, 400);
          const d = parsed.data;
          const target = await findRegistry(d.id);
          if (!target) return json({ ok: false, error: 'Admin not found' }, 404);
          const targetIsSuper = Boolean(target.is_super_admin);
          if (targetIsSuper && !actorIsSuper) {
            return json({ ok: false, error: 'Only a super admin can change a super admin.' }, 403);
          }
          if (d.is_super_admin !== undefined && d.is_super_admin !== targetIsSuper && !actorIsSuper) {
            return json({ ok: false, error: 'Only a super admin can change super-admin status.' }, 403);
          }
          const nextSuper = actorIsSuper && d.is_super_admin !== undefined ? d.is_super_admin : targetIsSuper;
          const currentPerms = expandAdminPermissions(target.permissions);
          let nextPerms = nextSuper ? [] : d.permissions === undefined ? currentPerms : expandAdminPermissions(d.permissions);
          if (!nextSuper && !actorIsSuper) {
            const extra = nextPerms.filter((p) => !actorPerms.includes(p));
            if (extra.length) return json({ ok: false, error: 'You can only grant permissions your own admin account has.' }, 403);
          }
          const isSelf = target.user_id === admin.id;
          if (isSelf && (nextSuper !== targetIsSuper || !sameList(nextPerms, currentPerms))) {
            return json({ ok: false, error: 'You cannot change your own permissions or super-admin flag. Ask another super admin.' }, 400);
          }
          if (targetIsSuper && !nextSuper && target.status === 'active') {
            const [{ count }] = await sql<{ count: number }[]>`
              select count(*)::int as count from public.account_registry
              where kind = 'admin' and status = 'active' and is_super_admin = true and id <> ${target.id}`;
            if (count < 1) return json({ ok: false, error: 'You cannot remove the last super admin.' }, 400);
          }
          const fullName = d.full_name.trim() || target.full_name || target.email.split('@')[0];
          await sql`
            update public.account_registry
            set full_name = ${fullName}, is_super_admin = ${nextSuper}, permissions = ${sql.json(nextPerms as never)}, updated_at = now()
            where id = ${target.id}`;
          if (target.status === 'active' && target.user_id) {
            await sql`update public.profiles set full_name = ${fullName}, updated_at = now() where id = ${target.user_id}`;
            await sql`
              insert into public.admin_permissions (admin_id, is_super_admin, permissions)
              values (${target.user_id}, ${nextSuper}, ${sql.json(nextPerms as never)})
              on conflict (admin_id) do update set is_super_admin = excluded.is_super_admin, permissions = excluded.permissions, updated_at = now()`;
            if (supabase) {
              const { error: metaErr } = await supabase.auth.admin.updateUserById(target.user_id, { user_metadata: { full_name: fullName } });
              if (metaErr) console.warn('[api/admin admins update] auth metadata:', metaErr.message);
            }
          }
          await audit('admin.updated', 'account_registry', target.id, {
            email: target.email,
            is_super_admin: nextSuper,
            permissions: nextSuper ? ['*'] : nextPerms,
            claimed: target.status === 'active',
          });
          return json({ ok: true });
        }

        if (action === 'remove') {
          const parsed = z.object({ action: z.literal('remove'), id: z.string().uuid() }).safeParse(body);
          if (!parsed.success) return json({ ok: false, error: 'Invalid admin id' }, 400);
          const target = await findRegistry(parsed.data.id);
          if (!target) return json({ ok: false, error: 'Admin not found' }, 404);
          if (target.user_id && target.user_id === admin.id) {
            return json({ ok: false, error: 'You cannot remove your own admin access.' }, 400);
          }
          if (target.is_super_admin) {
            if (!actorIsSuper) return json({ ok: false, error: 'Only a super admin can remove a super admin.' }, 403);
            if (target.status === 'active') {
              const [{ count }] = await sql<{ count: number }[]>`
                select count(*)::int as count from public.account_registry
                where kind = 'admin' and status = 'active' and is_super_admin = true and id <> ${target.id}`;
              if (count < 1) return json({ ok: false, error: 'You cannot remove the last super admin.' }, 400);
            }
          }
          if (target.status === 'pending' || !target.user_id) {
            await sql`delete from public.account_registry where id = ${target.id}`;
            await audit('admin.invite_revoked', 'account_registry', target.id, { email: target.email });
            return json({ ok: true, message: `${target.email} admin invite removed.` });
          }
          // D-061: an admin who is also a trainer keeps a trainer-only login; everyone else becomes a member.
          const trainerRows = await sql<{ id: string }[]>`
            select id from public.trainers
            where user_id = ${target.user_id} or (user_id is null and lower(email) = lower(${target.email})) limit 1`;
          const nextKind = trainerRows[0] ? 'trainer' : 'member';
          await sql.begin(async (tx) => {
            await tx`update public.profiles set role = ${nextKind}, updated_at = now() where id = ${target.user_id}`;
            await tx`delete from public.admin_permissions where admin_id = ${target.user_id}`;
            await tx`update public.account_registry set kind = ${nextKind}, is_super_admin = false, permissions = '[]'::jsonb, updated_at = now() where id = ${target.id}`;
            if (trainerRows[0]) {
              await tx`update public.trainers set user_id = coalesce(user_id, ${target.user_id}), updated_at = now() where id = ${trainerRows[0].id}`;
            }
          });
          await audit('admin.removed', 'account_registry', target.id, {
            email: target.email,
            was_super_admin: Boolean(target.is_super_admin),
            user_id: target.user_id,
            downgraded_to: nextKind,
          });
          return json({
            ok: true,
            message: trainerRows[0] ? `${target.email} admin access removed. They keep their trainer login at /trainer.` : `${target.email} admin access removed.`,
          });
        }

        if (action === 'send_reset') {
          const parsed = z.object({ action: z.literal('send_reset'), id: z.string().uuid() }).safeParse(body);
          if (!parsed.success) return json({ ok: false, error: 'Invalid admin id' }, 400);
          const target = await findRegistry(parsed.data.id);
          if (!target) return json({ ok: false, error: 'Admin not found' }, 404);
          if (target.status !== 'active' || !target.user_id) {
            return json({ ok: false, error: 'This admin has not created their password yet. Ask them to sign up at /admin/signup first.' }, 400);
          }
          const profileRows = await sql<{ email: string | null }[]>`select email from public.profiles where id = ${target.user_id} limit 1`;
          const targetEmail = profileRows[0]?.email || target.email;
          const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
          const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
          if (!url || !anonKey) return json({ ok: false, error: 'Supabase auth is not configured on this deployment.' }, 503);
          const origin = (req.headers.get('origin') || SITE_URL || new URL(req.url).origin).replace(/\/$/, '');
          const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
          const { error: mailErr } = await anon.auth.resetPasswordForEmail(targetEmail, {
            redirectTo: `${origin}/admin/reset-password`,
          });
          if (mailErr) {
            const status = mailErr.status === 429 ? 429 : 400;
            const invalidAddress = /email_address_invalid|invalid/i.test(`${mailErr.code || ''} ${mailErr.message || ''}`);
            return json(
              {
                ok: false,
                error:
                  mailErr.status === 429
                    ? 'Too many reset emails requested. Please wait a few minutes and try again.'
                    : invalidAddress
                      ? `Supabase rejected ${targetEmail} as an email address, so the reset link could not be sent. A .local login cannot receive email — use a real email address for this admin (or send a reset email to another real-inbox admin).`
                      : 'Could not request the reset email. Check that a real inbox is used and try again.',
              },
              status,
            );
          }
          await audit('admin.reset_email_requested', 'account_registry', target.id, { email: targetEmail });
          return json({
            ok: true,
            message: `Reset email requested for ${targetEmail}. Delivery uses Supabase's default email service and only reaches a real inbox.`,
          });
        }
        return json({ ok: false, error: 'Unknown admin action' }, 400);
      }
      default:
        return json({ ok: false, error: 'Unknown resource' }, 404);
    }
  } catch (err) {
    console.error('[api/admin POST]', err);
    return json({ ok: false, error: 'Could not save changes' }, 500);
  }
}
