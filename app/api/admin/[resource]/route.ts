import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { adminGate } from '@/lib/auth';
import { adminLeadUpdateSchema, adminMembershipUpdateSchema, adminPlanUpdateSchema } from '@/lib/validation';
import { getPaymentsMode, razorpayRefund } from '@/lib/payments';
import { addMonths, isoDate, newMockId } from '@/lib/fulfillment';
import { configStatus } from '@/lib/http';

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
  id: z.string().uuid(),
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
  photo_url: z.string().trim().max(400).optional().or(z.literal('')),
  verified: z.boolean(),
  active: z.boolean(),
  sort_order: z.number().int().min(0).max(999).optional(),
});
const gallerySchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  title: z.string().trim().min(2).max(160),
  alt_text: z.string().trim().min(5).max(400),
  image_url: z.string().trim().min(3).max(400),
  category: z.string().trim().max(60).optional().or(z.literal('')),
  credit: z.string().trim().max(200).optional().or(z.literal('')),
  approved: z.boolean(),
  sort_order: z.number().int().min(0).max(999).optional(),
});

function csvCell(v: unknown) {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Avoid CSV formula injection in spreadsheet apps.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const lines = [cols.map(csvCell).join(',')];
  for (const r of rows) lines.push(cols.map((c) => csvCell(r[c])).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export async function GET(req: Request, ctx: { params: Promise<{ resource: string }> }) {
  const gate = await adminGate(req);
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);
  const admin = gate.user;
  const { resource } = await ctx.params;
  const url = new URL(req.url);
  const sql = getSql();

  try {
    switch (resource) {
      case 'overview': {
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
            (select count(*)::int from public.memberships where status = 'expiring' or (status = 'active' and expiry_date <= current_date + 7)) as expiring_soon
        `;
        const recent_leads = await sql`select id, name, phone, goal, source, status, created_at::text from public.leads order by created_at desc limit 8`;
        const recent_payments = await sql`
          select p.id, p.amount_inr, p.status, p.gateway, p.created_at::text, m.member_name
          from public.payments p left join public.memberships m on m.id = p.membership_id
          order by p.created_at desc limit 8`;
        return json({ ok: true, admin: { email: admin.email, name: admin.full_name }, config: configStatus(), counts, recent_leads, recent_payments });
      }
      case 'leads':
        return json({ ok: true, rows: await sql`select id, name, phone, email, goal, source, utm_source, utm_medium, utm_campaign, fbclid, consent, status, trial_status, notes, created_at::text from public.leads order by created_at desc limit 300` });
      case 'trials':
        return json({ ok: true, rows: await sql`select id, lead_id, name, phone, email, preferred_date::text, preferred_slot, interest, consent, status, notes, created_at::text from public.trials order by created_at desc limit 300` });
      case 'enquiries':
        return json({ ok: true, rows: await sql`select id, name, phone, email, topic, message, source, consent, status, created_at::text from public.enquiries order by created_at desc limit 300` });
      case 'plans':
        return json({ ok: true, rows: await sql`select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, seats_sold, valid_from::text, valid_to::text, auto_renew, active, terms_status, terms_notes, sort_order from public.membership_plans order by sort_order asc` });
      case 'offers':
        return json({ ok: true, rows: await sql`select id, slug, title, description, price_inr, duration_months, inclusions, terms_notes, valid_from::text, valid_to::text, active, terms_status from public.offers order by created_at desc` });
      case 'memberships':
        return json({ ok: true, rows: await sql`select m.id, m.member_name, m.member_phone, m.member_email, m.status, m.start_date::text, m.expiry_date::text, m.auto_renew, m.price_paid_inr, m.cancelled_at::text, m.created_at::text, mp.name as plan_name, mp.slug as plan_slug, (select p.status from public.payments p where p.membership_id = m.id order by p.created_at desc limit 1) as last_payment_status from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id order by m.created_at desc limit 300` });
      case 'payments':
        return json({ ok: true, rows: await sql`select p.id, p.amount_inr, p.currency, p.status, p.gateway, p.razorpay_order_id, p.razorpay_payment_id, p.method, p.failure_reason, p.refund_id, p.created_at::text, p.verified_at::text, m.member_name, m.member_phone, mp.name as plan_name, p.membership_id from public.payments p left join public.memberships m on m.id = p.membership_id left join public.membership_plans mp on mp.id = p.plan_id order by p.created_at desc limit 300` });
      case 'trainers':
        return json({ ok: true, rows: await sql`select id, name, role_title, specializations, bio, photo_url, verified, active, sort_order from public.trainers order by sort_order asc` });
      case 'gallery':
        return json({ ok: true, rows: await sql`select id, title, alt_text, image_url, category, credit, approved, sort_order from public.gallery_media order by sort_order asc` });
      case 'audit':
        return json({ ok: true, rows: await sql`select id, actor_email, action, entity, entity_id, details, created_at::text from public.audit_logs order by created_at desc limit 200` });
      case 'webhooks':
        return json({ ok: true, rows: await sql`select id, provider, event_id, event_type, processed_at::text from public.webhook_events order by processed_at desc limit 200` });
      case 'export': {
        const type = url.searchParams.get('type') || 'leads';
        let rows: Record<string, unknown>[] = [];
        if (type === 'leads') rows = await sql`select id, name, phone, email, goal, source, utm_source, utm_medium, utm_campaign, status, trial_status, consent, created_at::text from public.leads order by created_at desc`;
        else if (type === 'trials') rows = await sql`select id, name, phone, email, preferred_date::text, preferred_slot, interest, status, created_at::text from public.trials order by created_at desc`;
        else if (type === 'enquiries') rows = await sql`select id, name, phone, email, topic, message, status, created_at::text from public.enquiries order by created_at desc`;
        else if (type === 'memberships') rows = await sql`select m.id, m.member_name, m.member_phone, m.member_email, mp.name as plan, m.status, m.start_date::text, m.expiry_date::text, m.price_paid_inr, m.created_at::text from public.memberships m left join public.membership_plans mp on mp.id = m.plan_id order by m.created_at desc`;
        else if (type === 'payments') rows = await sql`select p.id, m.member_name, m.member_phone, mp.name as plan, p.amount_inr, p.currency, p.status, p.gateway, p.razorpay_order_id, p.razorpay_payment_id, p.method, p.created_at::text, p.verified_at::text from public.payments p left join public.memberships m on m.id = p.membership_id left join public.membership_plans mp on mp.id = p.plan_id order by p.created_at desc`;
        else return json({ ok: false, error: 'Unknown export type' }, 400);
        const csv = toCsv(rows as Record<string, unknown>[]);
        return new Response(csv || 'no rows', {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="club-t3-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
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
      values (${admin!.id}, ${admin!.email}, ${action}, ${entity}, ${entityId}, ${sql.json(details as never)})`;
  }

  try {
    switch (resource) {
      case 'leads': {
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
        const parsed = enquiryUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: 'Invalid input' }, 400);
        const rows = await sql`update public.enquiries set status = ${parsed.data.status}, updated_at = now() where id = ${parsed.data.id} returning id, status`;
        if (!rows[0]) return json({ ok: false, error: 'Enquiry not found' }, 404);
        await audit('enquiry.updated', 'enquiries', parsed.data.id, { status: parsed.data.status });
        return json({ ok: true, row: rows[0] });
      }
      case 'plans': {
        const parsed = adminPlanUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid plan' }, 400);
        const d = parsed.data;
        const existing = await sql`select id, price_inr, duration_months, active, terms_status from public.membership_plans where slug = ${d.slug} limit 1`;
        const prev = existing[0];
        if (!prev) return json({ ok: false, error: 'Plan not found' }, 404);
        const nextPrice = d.price_inr === undefined ? prev.price_inr : d.price_inr;
        const nextDuration = d.duration_months === undefined ? prev.duration_months : d.duration_months;
        const nextActive = d.active === undefined ? prev.active : d.active;
        const nextTerms = d.terms_status === undefined ? prev.terms_status : d.terms_status;
        // Integrity: a plan can only be publicly active when its price, duration and terms are confirmed.
        if (nextActive && nextTerms === 'VERIFIED' && (nextPrice === null || nextDuration === null)) {
          return json({ ok: false, error: 'Set a confirmed price and duration before making this plan active and verified.' }, 400);
        }
        if (nextActive && nextTerms !== 'VERIFIED') {
          return json({ ok: false, error: 'Mark the terms as VERIFIED before making this plan active.' }, 400);
        }
        const rows = await sql`
          update public.membership_plans set
            name = ${d.name},
            description = ${d.description === undefined ? null : d.description || null},
            duration_months = ${nextDuration},
            price_inr = ${nextPrice},
            joining_fee_inr = ${d.joining_fee_inr === undefined ? null : d.joining_fee_inr},
            features = coalesce(${d.features !== undefined ? sql.json(d.features as never) : null}::jsonb, features),
            pt_included = ${d.pt_included ?? false},
            seats_total = ${d.seats_total === undefined ? null : d.seats_total},
            auto_renew = ${d.auto_renew ?? false},
            active = ${nextActive},
            terms_status = ${nextTerms},
            updated_at = now()
          where slug = ${d.slug} returning id, slug, name, active, terms_status, price_inr, duration_months`;
        await audit('plan.updated', 'membership_plans', rows[0].id, { slug: d.slug, active: nextActive, terms_status: nextTerms, price_inr: nextPrice, duration_months: nextDuration });
        return json({ ok: true, row: rows[0] });
      }
      case 'offers': {
        const parsed = offerUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid offer' }, 400);
        const d = parsed.data;
        if (d.active && d.terms_status === 'VERIFIED' && (d.price_inr === null || d.price_inr === undefined || !d.duration_months)) {
          return json({ ok: false, error: 'An offer needs a confirmed price and duration before it can be published.' }, 400);
        }
        const rows = await sql`
          update public.offers set
            title = ${d.title},
            description = ${d.description || null},
            price_inr = ${d.price_inr ?? null},
            duration_months = ${d.duration_months ?? null},
            inclusions = ${sql.json((d.inclusions || []) as never)},
            terms_notes = ${d.terms_notes || null},
            valid_from = ${d.valid_from || null},
            valid_to = ${d.valid_to || null},
            active = ${d.active ?? false},
            terms_status = ${d.terms_status ?? 'TERMS_PENDING'},
            updated_at = now()
          where id = ${d.id} returning id, slug, title, active, terms_status`;
        if (!rows[0]) return json({ ok: false, error: 'Offer not found' }, 404);
        await audit('offer.updated', 'offers', d.id, { active: d.active ?? false, terms_status: d.terms_status ?? 'TERMS_PENDING' });
        return json({ ok: true, row: rows[0] });
      }
      case 'memberships': {
        const parsed = adminMembershipUpdateSchema.safeParse(body);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message || 'Invalid input' }, 400);
        const d = parsed.data;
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
      default:
        return json({ ok: false, error: 'Unknown resource' }, 404);
    }
  } catch (err) {
    console.error('[api/admin POST]', err);
    return json({ ok: false, error: 'Could not save changes' }, 500);
  }
}
