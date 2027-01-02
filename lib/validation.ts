import { z } from 'zod';
import { photoUrlProblem } from './profile-photo';

// Accepts 10-digit Indian mobiles, with optional +91 prefix and optional spaces/dashes between digits.
const phoneRegex = /^(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}$/;

const cleanPhone = (v: string) => v.replace(/[\s-]/g, '');

export const leadSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(80),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Enter a valid 10-digit Indian mobile number')
    .transform(cleanPhone),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(120).optional().or(z.literal('')),
  goal: z.string().trim().max(160).optional().or(z.literal('')),
  source: z.string().trim().max(48).optional(),
  consent: z.literal(true, { message: 'Please accept the privacy consent to continue' }),
  utm_source: z.string().max(80).optional().or(z.literal('')),
  utm_medium: z.string().max(80).optional().or(z.literal('')),
  utm_campaign: z.string().max(120).optional().or(z.literal('')),
  utm_content: z.string().max(120).optional().or(z.literal('')),
  utm_term: z.string().max(120).optional().or(z.literal('')),
  fbclid: z.string().max(200).optional().or(z.literal('')),
  // honeypot: must remain empty
  company: z.string().max(0).optional().or(z.literal('')),
});

export const trialSchema = leadSchema.extend({
  preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').optional().or(z.literal('')),
  preferred_slot: z.enum(['early_morning', 'morning', 'afternoon', 'evening', 'any']).optional().or(z.literal('')),
  interest: z.string().trim().max(120).optional().or(z.literal('')),
});

export const enquirySchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(80),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Enter a valid 10-digit Indian mobile number')
    .transform(cleanPhone),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(120).optional().or(z.literal('')),
  topic: z.string().trim().max(80).optional().or(z.literal('')),
  message: z.string().trim().min(5, 'Please write a short message').max(1500),
  consent: z.literal(true, { message: 'Please accept the privacy consent to continue' }),
  company: z.string().max(0).optional().or(z.literal('')),
});

export const checkoutSchema = z.object({
  plan_slug: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Enter a valid 10-digit Indian mobile number')
    .transform(cleanPhone),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(120),
  consent: z.literal(true, { message: 'Please accept the terms and privacy consent' }),
  lead_id: z.string().uuid().optional().or(z.literal('')),
  /** D-045: opt in to a Razorpay autopay mandate (recurring). Only honoured when the plan has a subscription plan id. */
  autopay: z.boolean().optional(),
});

export const adminLeadUpdateSchema = z.object({
  status: z.enum([
    'new',
    'contacted',
    'trial_booked',
    'trial_attended',
    'checkout_started',
    'paid',
    'active',
    'expiring',
    'renewed',
    'lapsed',
    'closed',
  ]),
  trial_status: z.enum(['none', 'requested', 'scheduled', 'attended', 'cancelled']).optional(),
  notes: z.string().max(2000).optional().or(z.literal('')),
});

const optionalLink = z
  .string()
  .trim()
  .max(700)
  .refine((v) => v === '' || /^https?:\/\//i.test(v) || /^\/(?!\/)/.test(v), 'Use a /path or a full https:// URL');

const optionalDateTime = z
  .string()
  .trim()
  .max(40)
  .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Enter a valid date and time');

/** Optional profile photo URL: empty clears it; otherwise a /path or full http(s) URL. */
const optionalPhotoUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => photoUrlProblem(v) === null, 'Use an uploaded photo, a /path or a full https:// URL');

export const adminPlanUpdateSchema = z.object({
  slug: z.string().min(2).max(80),
  name: z.string().trim().min(2).max(80),
  description: z.string().max(600).optional().or(z.literal('')),
  duration_months: z.number().int().min(1).max(60).nullable().optional(),
  price_inr: z.number().int().min(0).max(5000000).nullable().optional(),
  joining_fee_inr: z.number().int().min(0).max(500000).nullable().optional(),
  features: z.array(z.string().max(160)).max(12).optional(),
  pt_included: z.boolean().optional(),
  seats_total: z.number().int().min(0).max(100000).nullable().optional(),
  auto_renew: z.boolean().optional(),
  active: z.boolean().optional(),
  terms_status: z.enum(['VERIFIED', 'TERMS_PENDING']).optional(),
  /** D-063: optional scheduled public release time (ISO). Blank/null publishes as soon as active. */
  publish_at: optionalDateTime.nullable().optional(),
});

export const adminOfferUpdateSchema = z.object({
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
  publish_at: optionalDateTime.nullable().optional(),
});

/** D-061: add/edit trainer + optional login email and "Add to admin" access. */
export const trainerSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  name: z.string().trim().min(2, 'Enter the trainer’s name').max(100),
  role_title: z.string().trim().max(100).optional().or(z.literal('')),
  specializations: z.array(z.string().max(80)).max(10).optional(),
  bio: z.string().max(1200).optional().or(z.literal('')),
  photo_url: optionalPhotoUrl.optional().or(z.literal('')),
  verified: z.boolean(),
  active: z.boolean(),
  sort_order: z.number().int().min(0).max(999).optional(),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160).optional().or(z.literal('')),
  add_to_admin: z.boolean().optional(),
  is_super_admin: z.boolean().optional(),
  permissions: z.array(z.string().max(60)).max(60).optional(),
});

export const adminMembershipUpdateSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(['activate', 'mark_expiring', 'expire', 'cancel', 'refund']),
  notes: z.string().max(500).optional().or(z.literal('')),
});

/** D-044: admin member lifecycle actions (add invite is separate). */
export const memberActionSchema = z.object({
  action: z.enum(['add', 'remove', 'restore', 'purge', 'set_photo']),
  id: z.string().uuid().optional().or(z.literal('')),
  /** Only for action = set_photo: uploaded photo URL, or empty to remove the photo. */
  photo_url: optionalPhotoUrl.optional().or(z.literal('')),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160).optional().or(z.literal('')),
  full_name: z.string().trim().max(80).optional().or(z.literal('')),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || phoneRegex.test(v), 'Enter a valid 10-digit Indian mobile number')
    .transform((v) => (v ? cleanPhone(v) : ''))
    .optional()
    .or(z.literal('')),
});

/* ── admin dashboard (updates, admins) ───────────────────────────────────── */

export const siteUpdateSchema = z
  .object({
    id: z.string().uuid().optional().or(z.literal('')),
    title: z.string().trim().min(2, 'Enter an update title').max(140),
    body: z.string().trim().min(2, 'Write the update message').max(4000),
    image_url: optionalLink.optional().or(z.literal('')),
    link_url: optionalLink.optional().or(z.literal('')),
    link_label: z.string().trim().max(60).optional().or(z.literal('')),
    display_mode: z.enum(['popup', 'banner', 'both', 'page']),
    active: z.boolean(),
    pinned: z.boolean(),
    priority: z.number().int().min(-100).max(100),
    dismissible: z.boolean(),
    starts_at: optionalDateTime.optional().or(z.literal('')),
    ends_at: optionalDateTime.optional().or(z.literal('')),
  })
  .superRefine((v, ctx) => {
    if (v.starts_at && v.ends_at && Date.parse(v.ends_at) <= Date.parse(v.starts_at)) {
      ctx.addIssue({ code: 'custom', path: ['ends_at'], message: 'End time must be after the start time.' });
    }
    if (v.link_label && !v.link_url) {
      ctx.addIssue({ code: 'custom', path: ['link_url'], message: 'Add a link URL for the button label.' });
    }
  });

export const adminAddSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160),
  full_name: z.string().trim().max(80).optional().or(z.literal('')),
  // Legacy temporary-password field kept optional for old clients; D-044 sign-up sets the password.
  password: z.string().max(72).optional().or(z.literal('')),
  permissions: z.array(z.string().max(60)).max(60).optional(),
  is_super_admin: z.boolean().optional(),
});

/** D-044: email-first account registry entries added by an admin. */
export const memberAddSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160),
  full_name: z.string().trim().max(80).optional().or(z.literal('')),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || phoneRegex.test(v), 'Enter a valid 10-digit Indian mobile number')
    .transform((v) => (v ? cleanPhone(v) : ''))
    .optional()
    .or(z.literal('')),
});

/** D-044: admin-recorded offline payment (plan + mode only; time and amount are taken automatically). */
export const offlinePaymentSchema = z.object({
  member_email: z.string().trim().toLowerCase().email('Choose a member').max(160),
  plan_id: z.string().uuid('Choose a plan').optional().or(z.literal('')),
  plan_slug: z.string().trim().max(80).optional().or(z.literal('')),
  payment_mode: z.enum(['cash', 'upi', 'card', 'netbanking', 'cheque', 'other'], { message: 'Choose the payment mode' }),
  member_phone: z
    .string()
    .trim()
    .refine((v) => v === '' || phoneRegex.test(v), 'Enter a valid 10-digit Indian mobile number')
    .transform((v) => (v ? cleanPhone(v) : ''))
    .optional()
    .or(z.literal('')),
  member_name: z.string().trim().max(80).optional().or(z.literal('')),
  reference_note: z.string().trim().max(300).optional().or(z.literal('')),
});

export const adminUpdateSchema = z.object({
  id: z.string().uuid(),
  full_name: z.string().trim().min(2, 'Enter the admin name').max(80),
  permissions: z.array(z.string().max(60)).max(60).optional(),
  is_super_admin: z.boolean().optional(),
});

export type LeadInput = z.infer<typeof leadSchema>;
export type TrialInput = z.infer<typeof trialSchema>;
export type EnquiryInput = z.infer<typeof enquirySchema>;
export type SiteUpdateInput = z.infer<typeof siteUpdateSchema>;

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || 'Please check the form fields';
}
