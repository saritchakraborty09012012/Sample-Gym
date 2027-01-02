import 'server-only';
import { safeQuery } from './db';
import { PLAN_FALLBACK, type Plan } from './plans';
import { GALLERY_FALLBACK, PROGRAM_FALLBACK, type GalleryItem, type Program } from './site';

export type { Plan } from './plans';

export type Offer = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  price_inr: number | null;
  duration_months: number | null;
  inclusions: string[];
  terms_notes: string | null;
  valid_from: string | null;
  valid_to: string | null;
  active: boolean;
  terms_status: 'VERIFIED' | 'TERMS_PENDING';
};

export type Trainer = {
  id: string;
  name: string;
  role_title: string | null;
  specializations: string[];
  bio: string | null;
  photo_url: string | null;
};

function asArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  return [];
}

export async function getPrograms(): Promise<Program[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<Program[]>`
      select slug, title, category, summary, details, visibility, sort_order
      from public.programmes
      where active = true and visibility in ('verified','enquiry_only')
      order by sort_order asc
    `;
    return rows.length ? rows : PROGRAM_FALLBACK;
  }, PROGRAM_FALLBACK);
}

export async function getGallery(): Promise<GalleryItem[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<GalleryItem[]>`
      select title, alt_text, image_url, category, credit, sort_order
      from public.gallery_media
      where approved = true
      order by sort_order asc
    `;
    return rows.length ? rows : GALLERY_FALLBACK;
  }, GALLERY_FALLBACK);
}

/**
 * Public plans for display. Database plans (active + VERIFIED) win; when the
 * database is empty or unreachable, the owner-approved launch plans are shown.
 */
export async function getPublicPlans(): Promise<Plan[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<Plan[]>`
      select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features,
             pt_included, seats_total, seats_sold, valid_from::text, valid_to::text, auto_renew,
             active, terms_status, terms_notes, sort_order
      from public.membership_plans
      where active = true and terms_status = 'VERIFIED'
        and (publish_at is null or publish_at <= now())
      order by sort_order asc
    `;
    return rows.length ? rows.map((r) => ({ ...r, features: asArray(r.features) })) : PLAN_FALLBACK;
  }, PLAN_FALLBACK);
}

/**
 * Plans that can be paid for online. Strictly from the database - launch
 * placeholder plans are never offered for payment.
 */
export async function getCheckoutPlans(): Promise<Plan[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<Plan[]>`
      select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features,
             pt_included, seats_total, seats_sold, valid_from::text, valid_to::text, auto_renew,
             active, terms_status, terms_notes, sort_order
      from public.membership_plans
      where active = true and terms_status = 'VERIFIED'
        and (publish_at is null or publish_at <= now())
        and price_inr is not null and price_inr > 0 and duration_months is not null
        and (valid_from is null or valid_from <= current_date)
        and (valid_to is null or valid_to >= current_date)
      order by sort_order asc
    `;
    return rows.map((r) => ({ ...r, features: asArray(r.features) }));
  }, [] as Plan[]);
}

export async function getPublicPlanBySlug(slug: string): Promise<Plan | null> {
  return safeQuery(async (sql) => {
    const rows = await sql<Plan[]>`
      select id, slug, name, description, duration_months, price_inr, joining_fee_inr, features,
             pt_included, seats_total, seats_sold, valid_from::text, valid_to::text, auto_renew,
             active, terms_status, terms_notes, sort_order
      from public.membership_plans
      where slug = ${slug} and active = true and terms_status = 'VERIFIED'
        and (publish_at is null or publish_at <= now())
      limit 1
    `;
    const r = rows[0];
    return r ? { ...r, features: asArray(r.features) } : null;
  }, null);
}

export async function getPublicOffers(): Promise<Offer[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<Offer[]>`
      select id, slug, title, description, price_inr, duration_months, inclusions, terms_notes,
             valid_from::text, valid_to::text, active, terms_status
      from public.offers
      where active = true and terms_status = 'VERIFIED'
        and (publish_at is null or publish_at <= now())
        and (valid_from is null or valid_from <= current_date)
        and (valid_to is null or valid_to >= current_date)
      order by created_at desc
    `;
    return rows.map((r) => ({ ...r, inclusions: asArray(r.inclusions) }));
  }, []);
}

export async function getTrainers(): Promise<Trainer[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<Trainer[]>`
      select id, name, role_title, specializations, bio, photo_url
      from public.trainers
      where active = true and verified = true
      order by sort_order asc
    `;
    return rows.map((r) => ({ ...r, specializations: asArray(r.specializations) }));
  }, []);
}

export type SiteUpdateDisplayMode = 'popup' | 'banner' | 'both' | 'page';

export type PublicSiteUpdate = {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  link_url: string | null;
  link_label: string | null;
  display_mode: SiteUpdateDisplayMode;
  pinned: boolean;
  priority: number;
  dismissible: boolean;
  starts_at: string | null;
  ends_at: string | null;
  updated_at: string;
};

/**
 * Published site updates whose schedule window includes now.
 * Order: pinned first, then higher priority, then newest.
 */
export async function getPublicUpdates(): Promise<PublicSiteUpdate[]> {
  return safeQuery(async (sql) => {
    const rows = await sql<PublicSiteUpdate[]>`
      select id, title, body, image_url, link_url, link_label, display_mode, pinned, priority, dismissible,
             starts_at::text, ends_at::text, updated_at::text
      from public.site_updates
      where active = true
        and (starts_at is null or starts_at <= now())
        and (ends_at is null or ends_at >= now())
      order by pinned desc, priority desc, created_at desc
      limit 12
    `;
    return rows;
  }, [] as PublicSiteUpdate[]);
}

/** Refund policy is a blank field until the gym supplies approved text. */
export async function getRefundPolicy(): Promise<string | null> {
  return safeQuery(async (sql) => {
    const rows = await sql<{ value: { refund_policy?: string } }[]>`
      select value from public.site_settings where key = 'policies' and is_public = true limit 1
    `;
    const text = rows[0]?.value?.refund_policy;
    return typeof text === 'string' && text.trim().length > 20 ? text.trim() : null;
  }, null);
}

export function planIsPurchasable(plan: Plan): boolean {
  return plan.active && plan.terms_status === 'VERIFIED' && typeof plan.price_inr === 'number' && plan.price_inr > 0;
}
