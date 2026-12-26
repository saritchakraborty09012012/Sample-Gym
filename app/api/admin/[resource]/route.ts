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
  adminAddSchema,
  adminUpdateSchema,
  siteUpdateSchema,
} from '@/lib/validation';
import { getPaymentsMode, razorpayRefund } from '@/lib/payments';
import { addMonths, isoDate, newMockId } from '@/lib/fulfillment';
import { toCsv } from '@/lib/csv';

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
const offerUpdateSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  slug: z
    .string()
    .trim()
    .max(80)
    .regex(/^$|^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug can use lowercase letters, numbers and hyphens only')
    .optional(),
  title: z.string().trim().min(2).max(120),
  description: z.string().max(1000).optional().or(z.literal('')),
  price_inr: z.number().int().min(0).max(5000000).nullable().optional(),
  duration_months: z.number().int().min(1).max(60).nullable().optional(),
  inclusions: z.array(z.string().max(200)).max(12).optional(),
  terms_notes: z.string().max(2000).optional().or(z.literal('')),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  active: z.boolean().optional(),
  terms_status: z.enum(['VERIFIED', 'TERMS_PENDING']).optional(),
});
const trainerSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  name: z.string().trim().min(2).max(100),
  role_title: z.string().trim().max(100).optional().or(z.literal('')),
  specializations: z.array(z.string().max(80)).max(10).optional(),
  bio: z.string().max(1200).optional().or(z.literal('')),
  photo_url: z.string().trim().max(500).optional().or(z.literal('')),
  verified: z.boolean(),
  active: z.boolean(),
  sort_order: z.number().int().min(0).max(999).optional(),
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
          rows: await sql`select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, seats_sold, valid_from::text, valid_to::text, auto_renew, active, terms_status, terms_notes, sort_order from public.membership_plans order by sort_order asc, created_at asc`,
        });
      }
      case 'offers': {
        if (!can(admin, 'offers.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, slug, title, description, price_inr, duration_months, inclusions, terms_notes, valid_from::text, valid_to::text, active, terms_status, created_at::text from public.offers order by created_at desc`,
        });
      }
      case 'memberships': {
        if (!can(admin, 'memberships.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select m.id, m.member_name, m.member_phone, m.member_email, m.status, m.start_date::text, m.expiry_date::text, m.auto_renew, m.price_paid_inr, m.cancelled_at::text, m.created_at::text, m.updated_at::text, mp.name as plan_name, mp.slug as plan_slug, (select p.status from public.payments p where p.membership_id = m.id order by p.created_at desc limit 1) as last_payment_status from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id order by m.created_at desc limit 1000`,
        });
      }
      case 'payments': {
        if (!can(admin, 'payments.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select p.id, p.amount_inr, p.currency, p.status, p.gateway, p.razorpay_order_id, p.razorpay_payment_id, p.method, p.failure_reason, p.refund_id, p.created_at::text, p.verified_at::text, m.member_name, m.member_phone, mp.name as plan_name, p.membership_id from public.payments p left join public.memberships m on m.id = p.membership_id left join public.membership_plans mp on mp.id = p.plan_id order by p.created_at desc limit 1000`,
        });
      }
      case 'trainers': {
        if (!can(admin, 'trainers.view')) return denied();
        return json({
          ok: true,
          rows: await sql`select id, name, role_title, specializations, bio, photo_url, verified, active, sort_order, created_at::text from public.trainers order by sort_order asc, created_at asc`,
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
          { id: string; email: string | null; full_name: string | null; created_at: string; is_super_admin: boolean | null; permissions: unknown }[]
        >`
          select p.id, p.email, p.full_name, p.created_at::text,
                 ap.is_super_admin, ap.permissions
          from public.profiles p
          left join public.admin_permissions ap on ap.admin_id = p.id
          where p.role = 'admin'
          order by ap.is_super_admin desc nulls last, p.created_at asc
        `;
        const rows = raw.map((r) => {
          const is_super_admin = Boolean(r.is_super_admin);
          return {
            id: r.id,
            email: r.email,
            full_name: r.full_name,
            created_at: r.created_at,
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
        else if (type === 'memberships') rows = await sql`select m.id, m.member_name, m.member_phone, m.member_email, mp.name as plan, m.status, m.start_date::text, m.expiry_date::text, m.price_paid_inr, m.auto_renew, m.created_at::text from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id order by m.created_at desc`;
        else if (type === 'payments') rows = await sql`select p.id, m.member_name, m.member_phone, mp.name as plan, p.amount_inr, p.currency, p.status, p.gateway, p.razorpay_order_id, p.razorpay_payment_id, p.method, p.created_at::text, p.verified_at::text from public.payments p left join public.memberships m on m.id = p.membership_id left join public.membership_plans mp on mp.id = p.plan_id order by p.created_at desc`;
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
        const existing = await sql<{ id: string; price_inr: number | null; duration_months: number | null; active: boolean; terms_status: string }[]>`
          select id, price_inr, duration_months, active, terms_status from public.membership_plans where slug = ${d.slug} limit 1`;
        const prev = existing[0];
        const nextPrice = d.price_inr === undefined ? (prev ? prev.price_inr : null) : d.price_inr;
        const nextDuration = d.duration_months === undefined ? (prev ? prev.duration_months : null) : d.duration_months;
        const nextActive = d.active === undefined ? (prev ? prev.active : false) : d.active;
        const nextTerms = d.terms_status === undefined ? (prev ? prev.terms_status : 'TERMS_PENDING') : d.terms_status;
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
                updated_at = now()
              where slug = ${d.slug}
              returning id, slug, name, active, terms_status, price_inr, duration_months`;
          } else {
            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.slug)) {
              return json({ ok: false, error: 'Slug can use lowercase letters, numbers and hyphens only.' }, 400);
            }
            rows = await sql`
              insert into public.membership_plans
                (slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, active, terms_status)
              values
                (${d.slug}, ${d.name}, ${d.description || null}, ${nextDuration}, ${nextPrice}, ${d.joining_fee_inr ?? null},
                 ${sql.json(features as never)}, ${d.pt_included ?? false}, ${d.seats_total ?? null}, ${nextActive}, ${nextTerms})
              returning id, slug, name, active, terms_status, price_inr, duration_months`;
          }
        } catch (err) {
          if (isUniqueViolation(err)) return json({ ok: false, error: 'A plan with this slug already exists.' }, 409);
          throw err;
        }
        if (!rows[0]) return json({ ok: false, error: 'Plan not found' }, 404);
        await audit(prev ? 'plan.updated' : 'plan.created', 'membership_plans', rows[0].id, {
          slug: d.slug,
          active: nextActive,
          terms_status: nextTerms,
          price_inr: nextPrice,
          duration_months: nextDuration,
        });
        return json({ ok: true, row: rows[0] });
      }
      case 'offers': {
        if (!can(admin, 'offers.edit')) return denied();
        const parsed = offerUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid offer' }, 400);
        const d = parsed.data;
        const active = d.active ?? false;
        const terms = d.terms_status ?? 'TERMS_PENDING';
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
                inclusions = ${sql.json((d.inclusions || []) as never)},
                terms_notes = ${d.terms_notes || null},
                valid_from = ${d.valid_from || null},
                valid_to = ${d.valid_to || null},
                active = ${active},
                terms_status = ${terms},
                updated_at = now()
              where id = ${d.id} returning id, slug, title, active, terms_status`;
          } else {
            const slug = d.slug || slugify(d.title);
            if (!slug) return json({ ok: false, error: 'Enter a slug for the offer.' }, 400);
            rows = await sql`
              insert into public.offers
                (slug, title, description, price_inr, duration_months, inclusions, terms_notes, valid_from, valid_to, active, terms_status)
              values
                (${slug}, ${d.title}, ${d.description || null}, ${d.price_inr ?? null}, ${d.duration_months ?? null},
                 ${sql.json((d.inclusions || []) as never)}, ${d.terms_notes || null}, ${d.valid_from || null}, ${d.valid_to || null}, ${active}, ${terms})
              returning id, slug, title, active, terms_status`;
          }
        } catch (err) {
          if (isUniqueViolation(err)) return json({ ok: false, error: 'An offer with this slug already exists.' }, 409);
          throw err;
        }
        if (!rows[0]) return json({ ok: false, error: 'Offer not found' }, 404);
        await audit(d.id ? 'offer.updated' : 'offer.created', 'offers', rows[0].id, { slug: rows[0].slug, active, terms_status: terms });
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
          { id: string; status: string; plan_id: string | null; expiry_date: string | null; duration_months: number | null }[]
        >`
          select m.id, m.status, m.plan_id, m.expiry_date::text, mp.duration_months
          from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id
          where m.id = ${d.id} limit 1`;
        const m = mRows[0];
        if (!m) return json({ ok: false, error: 'Membership not found' }, 404);

        if (d.action === 'activate') {
          const today = new Date();
          const expiry = addMonths(today, m.duration_months ?? 1);
          await sql`update public.memberships set status = 'active', start_date = coalesce(start_date, ${isoDate(today)}),
                    expiry_date = coalesce(expiry_date, ${isoDate(expiry)}), cancelled_at = null, updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'mark_expiring') {
          await sql`update public.memberships set status = 'expiring', updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'expire') {
          await sql`update public.memberships set status = 'expired', auto_renew = false, updated_at = now() where id = ${d.id}`;
        } else if (d.action === 'cancel') {
          await sql`update public.memberships set status = 'cancelled', auto_renew = false, cancelled_at = now(), updated_at = now() where id = ${d.id}`;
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
                return json({ ok: false, error: 'Razorpay refund failed. Nothing was changed. Please check the Razorpay dashboard and try again.' }, 502);
              }
            } else {
              // Mock / offline payments: record the refund without calling a live gateway.
              refundId = newMockId('manual_refund');
              mode = pay.gateway === 'mock' ? 'mock' : 'manual';
            }
            await sql`update public.payments set status = 'refunded', refund_id = ${refundId}, refunded_at = now(), updated_at = now() where id = ${pay.id}`;
          }
          await sql`update public.memberships set status = 'refunded', auto_renew = false, cancelled_at = coalesce(cancelled_at, now()), updated_at = now() where id = ${d.id}`;
          await audit('membership.refunded', 'memberships', d.id, { refund_id: refundId, mode, notes: d.notes || null });
          return json({ ok: true, refund_id: refundId, mode });
        }
        await audit(`membership.${d.action}`, 'memberships', d.id, { notes: d.notes || null, previous_status: m.status });
        return json({ ok: true });
      }
      case 'trainers': {
        if (!can(admin, 'trainers.edit')) return denied();
        const parsed = trainerSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid trainer' }, 400);
        const d = parsed.data;
        if (d.verified && !d.bio) return json({ ok: false, error: 'Add a short verified bio before verifying a trainer profile.' }, 400);
        if (d.id) {
          const rows = await sql`
            update public.trainers set name = ${d.name}, role_title = ${d.role_title || null},
              specializations = ${sql.json((d.specializations || []) as never)}, bio = ${d.bio || null},
              photo_url = ${d.photo_url || null}, verified = ${d.verified}, active = ${d.active},
              sort_order = ${d.sort_order ?? 0}, updated_at = now()
            where id = ${d.id} returning id`;
          if (!rows[0]) return json({ ok: false, error: 'Trainer not found' }, 404);
          await audit('trainer.updated', 'trainers', d.id, { verified: d.verified, active: d.active });
          return json({ ok: true, id: d.id });
        }
        const rows = await sql<{ id: string }[]>`
          insert into public.trainers (name, role_title, specializations, bio, photo_url, verified, active, sort_order)
          values (${d.name}, ${d.role_title || null}, ${sql.json((d.specializations || []) as never)}, ${d.bio || null},
                  ${d.photo_url || null}, ${d.verified}, ${d.active}, ${d.sort_order ?? 0}) returning id`;
        await audit('trainer.created', 'trainers', rows[0].id, { verified: d.verified, active: d.active });
        return json({ ok: true, id: rows[0].id });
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
        if (!supabase) {
          return json({ ok: false, error: 'Admin account management needs SUPABASE_SERVICE_ROLE_KEY configured on the server.' }, 503);
        }
        const actorIsSuper = admin.admin.is_super_admin;
        const actorPerms = admin.admin.permissions;

        async function findAuthUserByEmail(email: string) {
          let page = 1;
          while (page <= 20) {
            const { data, error } = await supabase!.auth.admin.listUsers({ page, perPage: 200 });
            if (error) throw error;
            const found = data.users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
            if (found) return found;
            if (data.users.length < 200) return null;
            page += 1;
          }
          return null;
        }

        if (action === 'add') {
          const parsed = adminAddSchema.safeParse(body);
          if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid admin details' }, 400);
          const d = parsed.data;
          const wantSuper = Boolean(d.is_super_admin);
          if (wantSuper && !actorIsSuper) {
            return json({ ok: false, error: 'Only a super admin can create another super admin.' }, 403);
          }
          let perms = d.permissions === undefined ? expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS) : expandAdminPermissions(d.permissions);
          if (wantSuper) perms = [];
          if (!wantSuper && !actorIsSuper) {
            const extra = perms.filter((p) => !actorPerms.includes(p));
            if (extra.length) return json({ ok: false, error: 'You can only grant permissions your own admin account has.' }, 403);
          }
          const password = d.password || '';
          if (password && password.length < 6) {
            return json({ ok: false, error: 'Password must be at least 6 characters (Supabase minimum).' }, 400);
          }
          let authUser = await findAuthUserByEmail(d.email);
          if (authUser) {
            const existingProfile = await sql<{ role: string }[]>`select role from public.profiles where id = ${authUser.id} limit 1`;
            if (existingProfile[0]?.role === 'admin') {
              return json({ ok: false, error: 'This email is already an admin. Edit their permissions instead.' }, 409);
            }
            const { error: upErr } = await supabase.auth.admin.updateUserById(authUser.id, {
              ...(password ? { password } : {}),
              email_confirm: true,
              user_metadata: { ...(authUser.user_metadata || {}), full_name: d.full_name },
            });
            if (upErr) return json({ ok: false, error: upErr.message || 'Could not update the existing account.' }, 400);
          } else {
            if (!password) {
              return json({ ok: false, error: 'Set a temporary password (at least 6 characters) for the new admin.' }, 400);
            }
            const { data: created, error: createErr } = await supabase.auth.admin.createUser({
              email: d.email,
              password,
              email_confirm: true,
              user_metadata: { full_name: d.full_name },
            });
            if (createErr || !created.user) {
              return json({ ok: false, error: createErr?.message || 'Could not create the admin account.' }, 400);
            }
            authUser = created.user;
          }
          await sql`
            insert into public.profiles (id, email, full_name, role)
            values (${authUser.id}, ${d.email}, ${d.full_name}, 'admin')
            on conflict (id) do update set email = excluded.email, full_name = excluded.full_name, role = 'admin', updated_at = now()`;
          await sql`
            insert into public.admin_permissions (admin_id, is_super_admin, permissions)
            values (${authUser.id}, ${wantSuper}, ${sql.json(perms as never)})
            on conflict (admin_id) do update set is_super_admin = excluded.is_super_admin, permissions = excluded.permissions, updated_at = now()`;
          await audit(wantSuper ? 'admin.super_added' : 'admin.added', 'admin_permissions', authUser.id, {
            email: d.email,
            is_super_admin: wantSuper,
            permissions: wantSuper ? ['*'] : perms,
          });
          return json({ ok: true, id: authUser.id });
        }

        if (action === 'update') {
          const parsed = adminUpdateSchema.safeParse(body);
          if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid admin details' }, 400);
          const d = parsed.data;
          const targetRows = await sql<
            { id: string; email: string | null; full_name: string | null; is_super_admin: boolean; permissions: unknown }[]
          >`
            select p.id, p.email, p.full_name, coalesce(ap.is_super_admin, false) as is_super_admin, coalesce(ap.permissions, '[]'::jsonb) as permissions
            from public.profiles p left join public.admin_permissions ap on ap.admin_id = p.id
            where p.id = ${d.id} and p.role = 'admin' limit 1`;
          const target = targetRows[0];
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
          if (target.id === admin.id && (nextSuper !== targetIsSuper || !sameList(nextPerms, currentPerms))) {
            return json({ ok: false, error: 'You cannot change your own permissions or super-admin flag. Ask another super admin.' }, 400);
          }
          if (targetIsSuper && !nextSuper) {
            const [{ count }] = await sql<{ count: number }[]>`
              select count(*)::int as count from public.admin_permissions where is_super_admin = true and admin_id <> ${target.id}`;
            if (count < 1) return json({ ok: false, error: 'You cannot remove the last super admin.' }, 400);
          }
          await sql`update public.profiles set full_name = ${d.full_name}, updated_at = now() where id = ${d.id}`;
          await sql`
            insert into public.admin_permissions (admin_id, is_super_admin, permissions)
            values (${d.id}, ${nextSuper}, ${sql.json(nextPerms as never)})
            on conflict (admin_id) do update set is_super_admin = excluded.is_super_admin, permissions = excluded.permissions, updated_at = now()`;
          const { error: metaErr } = await supabase.auth.admin.updateUserById(d.id, {
            user_metadata: { full_name: d.full_name },
          });
          if (metaErr) console.warn('[api/admin admins update] auth metadata:', metaErr.message);
          await audit('admin.updated', 'admin_permissions', d.id, {
            email: target.email,
            is_super_admin: nextSuper,
            permissions: nextSuper ? ['*'] : nextPerms,
          });
          return json({ ok: true });
        }

        if (action === 'remove') {
          const parsed = z.object({ action: z.literal('remove'), id: z.string().uuid() }).safeParse(body);
          if (!parsed.success) return json({ ok: false, error: 'Invalid admin id' }, 400);
          const targetRows = await sql<{ id: string; email: string | null; is_super_admin: boolean }[]>`
            select p.id, p.email, coalesce(ap.is_super_admin, false) as is_super_admin
            from public.profiles p left join public.admin_permissions ap on ap.admin_id = p.id
            where p.id = ${parsed.data.id} and p.role = 'admin' limit 1`;
          const target = targetRows[0];
          if (!target) return json({ ok: false, error: 'Admin not found' }, 404);
          if (target.id === admin.id) return json({ ok: false, error: 'You cannot remove your own admin access.' }, 400);
          if (target.is_super_admin) {
            if (!actorIsSuper) return json({ ok: false, error: 'Only a super admin can remove a super admin.' }, 403);
            const [{ count }] = await sql<{ count: number }[]>`
              select count(*)::int as count from public.admin_permissions where is_super_admin = true and admin_id <> ${target.id}`;
            if (count < 1) return json({ ok: false, error: 'You cannot remove the last super admin.' }, 400);
          }
          await sql.begin(async (tx) => {
            await tx`update public.profiles set role = 'member', updated_at = now() where id = ${target.id}`;
            await tx`delete from public.admin_permissions where admin_id = ${target.id}`;
          });
          await audit('admin.removed', 'admin_permissions', target.id, {
            email: target.email,
            was_super_admin: Boolean(target.is_super_admin),
          });
          return json({ ok: true });
        }

        if (action === 'send_reset') {
          const parsed = z.object({ action: z.literal('send_reset'), id: z.string().uuid() }).safeParse(body);
          if (!parsed.success) return json({ ok: false, error: 'Invalid admin id' }, 400);
          const targetRows = await sql<{ id: string; email: string | null }[]>`
            select id, email from public.profiles where id = ${parsed.data.id} and role = 'admin' limit 1`;
          const target = targetRows[0];
          if (!target) return json({ ok: false, error: 'Admin not found' }, 404);
          if (!target.email) return json({ ok: false, error: 'This admin has no email address.' }, 400);
          const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
          const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
          if (!url || !anonKey) return json({ ok: false, error: 'Supabase auth is not configured on this deployment.' }, 503);
          const origin = (req.headers.get('origin') || SITE_URL || new URL(req.url).origin).replace(/\/$/, '');
          const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
          const { error: mailErr } = await anon.auth.resetPasswordForEmail(target.email, {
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
                      ? `Supabase rejected ${target.email} as an email address, so the reset link could not be sent. A .local login cannot receive email — use a real email address for this admin (or send a reset email to another real-inbox admin).`
                      : 'Could not request the reset email. Check that a real inbox is used and try again.',
              },
              status,
            );
          }
          await audit('admin.reset_email_requested', 'admin_permissions', target.id, { email: target.email });
          return json({
            ok: true,
            message: `Reset email requested for ${target.email}. Delivery uses Supabase's default email service and only reaches a real inbox.`,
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
