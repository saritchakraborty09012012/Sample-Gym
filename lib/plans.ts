/**
 * Membership plan display data.
 *
 * D-034: the owner asked for 2-3 realistic plans on the website right away.
 * These three plans are owner-approved launch placeholders until the gym
 * confirms final prices and inclusions (tracked in BLANK_FIELDS.md). They are
 * shown without any "sample" wording on the public site, as requested.
 * Database plans (active + VERIFIED) always replace this list when present.
 */

export type Plan = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  duration_months: number | null;
  price_inr: number | null;
  joining_fee_inr: number | null;
  features: string[];
  pt_included: boolean;
  seats_total: number | null;
  seats_sold: number;
  valid_from: string | null;
  valid_to: string | null;
  auto_renew: boolean;
  active: boolean;
  terms_status: 'VERIFIED' | 'TERMS_PENDING';
  terms_notes: string | null;
  sort_order: number;
};

export const PLAN_FALLBACK: Plan[] = [
  {
    id: 'plan-ignite',
    slug: 'ignite-monthly',
    name: 'Ignite',
    description: 'Your all-access pass to the full training floor — no long-term commitment.',
    duration_months: 1,
    price_inr: 1499,
    joining_fee_inr: null,
    features: [
      'Full access to strength, cardio, turf & studio',
      'Unisex, air-conditioned gym',
      'Open Mon–Sat, 6:00 AM – 9:30 PM',
      'No lock-in — renew when you are ready',
    ],
    pt_included: false,
    seats_total: null,
    seats_sold: 0,
    valid_from: null,
    valid_to: null,
    auto_renew: false,
    active: true,
    terms_status: 'VERIFIED',
    terms_notes: 'Owner-approved launch plan (D-034) — confirm final price and inclusions before live payments.',
    sort_order: 1,
  },
  {
    id: 'plan-momentum',
    slug: 'momentum-quarterly',
    name: 'Momentum',
    description: 'Three months to build a routine that actually sticks.',
    duration_months: 3,
    price_inr: 3999,
    joining_fee_inr: null,
    features: [
      'Everything in Ignite, for 3 months',
      'Full access to strength, cardio, turf & studio',
      'Unisex, air-conditioned gym',
      'Works out to just ₹1,333/month',
    ],
    pt_included: false,
    seats_total: null,
    seats_sold: 0,
    valid_from: null,
    valid_to: null,
    auto_renew: false,
    active: true,
    terms_status: 'VERIFIED',
    terms_notes: 'Owner-approved launch plan (D-034) — confirm final price and inclusions before live payments.',
    sort_order: 2,
  },
  {
    id: 'plan-elite',
    slug: 'elite-annual',
    name: 'Elite',
    description: 'A full year of training at our lowest monthly rate.',
    duration_months: 12,
    price_inr: 11999,
    joining_fee_inr: null,
    features: [
      'Everything in Ignite, for 12 months',
      'Full access to strength, cardio, turf & studio',
      'Unisex, air-conditioned gym',
      'Works out to just ₹1,000/month',
    ],
    pt_included: false,
    seats_total: null,
    seats_sold: 0,
    valid_from: null,
    valid_to: null,
    auto_renew: false,
    active: true,
    terms_status: 'VERIFIED',
    terms_notes: 'Owner-approved launch plan (D-034) — confirm final price and inclusions before live payments.',
    sort_order: 3,
  },
];

/** Rounded per-month price for a plan (null when either value is missing). */
export function planPerMonth(plan: Pick<Plan, 'duration_months' | 'price_inr'>): number | null {
  if (!plan.duration_months || plan.price_inr === null) return null;
  return Math.round(plan.price_inr / plan.duration_months);
}

/** Savings compared with paying the shortest plan's price for the same number of months. */
export function planSavings(
  plan: Pick<Plan, 'duration_months' | 'price_inr'>,
  plans: Pick<Plan, 'duration_months' | 'price_inr'>[],
): number {
  if (!plan.duration_months || plan.price_inr === null) return 0;
  const base = plans
    .filter((p) => p.duration_months && p.price_inr !== null)
    .sort((a, b) => (a.duration_months as number) - (b.duration_months as number))[0];
  if (!base || !base.duration_months || base.price_inr === null) return 0;
  if (plan.duration_months <= base.duration_months) return 0;
  return Math.max(0, base.price_inr * (plan.duration_months / base.duration_months) - plan.price_inr);
}

export function planDurationLabel(plan: Pick<Plan, 'duration_months'>): string {
  if (!plan.duration_months) return 'Membership';
  return `${plan.duration_months} month${plan.duration_months > 1 ? 's' : ''}`;
}
