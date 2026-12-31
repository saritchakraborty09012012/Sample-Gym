import type { Metadata } from 'next';
import { Suspense } from 'react';
import CheckoutClient from '@/components/forms/CheckoutClient';
import { getCheckoutPlans } from '@/lib/content';
import { autopayPeriodForMonths, getPaymentsMode, razorpayKeyMode } from '@/lib/payments';
import { getSql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Membership Checkout',
  description: 'Complete your Club T3 GYM Sector 4 membership online. Choose a plan, enter your details and pay securely.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/checkout' },
};

export default async function CheckoutPage() {
  const onlinePayments = getPaymentsMode() !== 'disabled';
  const plans = onlinePayments ? await getCheckoutPlans() : [];
  const payable = plans
    .filter((p) => p.price_inr !== null && p.duration_months !== null)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      description: p.description,
      duration_months: p.duration_months as number,
      price_inr: p.price_inr as number,
      joining_fee_inr: p.joining_fee_inr,
      features: p.features,
    }));

  // D-045: autopay (Razorpay subscription) is offered only for plans that have a subscription plan id
  // configured for the current key mode (test / live). Without one the checkout falls back to one-time orders.
  let autopayPlans: string[] = [];
  if (onlinePayments && getPaymentsMode() === 'razorpay') {
    try {
      const sql = getSql();
      // Only offer autopay when the mapping exists AND matches the current plan price / billing cadence
      // (the server re-validates this at checkout; a stale mapping silently disables autopay until
      // `npm run razorpay:setup` is re-run).
      const rows = await sql<{ plan_slug: string; amount_inr: number; period: string; interval_count: number }[]>`
        select plan_slug, amount_inr, period, interval_count from public.razorpay_plan_map where mode = ${razorpayKeyMode()}
      `;
      const bySlug = new Map(rows.map((r) => [r.plan_slug, r]));
      autopayPlans = payable
        .filter((p) => {
          const m = bySlug.get(p.slug);
          const expected = autopayPeriodForMonths(p.duration_months);
          return Boolean(m && expected && m.amount_inr === p.price_inr && m.period === expected.period && m.interval_count === expected.interval);
        })
        .map((p) => p.slug);
    } catch {
      autopayPlans = [];
    }
  }

  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Membership checkout</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl lg:text-6xl">
          Join <span className="text-volt">Club T3 GYM.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
          {payable.length > 0
            ? 'Choose a plan and complete the details. Payment is processed securely by the configured gateway; memberships activate only after the payment is verified.'
            : 'Online checkout is opening soon. See the membership plans and join on WhatsApp or at the gym today.'}
        </p>
        <div className="mt-8">
          <Suspense fallback={<div className="card p-6 text-sm text-muted">Loading checkout.</div>}>
            <CheckoutClient plans={payable} autopayPlans={autopayPlans} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
