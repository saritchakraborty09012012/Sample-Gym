import type { Metadata } from 'next';
import { Suspense } from 'react';
import CheckoutClient from '@/components/forms/CheckoutClient';
import { getPublicPlans } from '@/lib/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Membership Checkout',
  description: 'Complete your Club T3 GYM Sector 4 membership. Prices and plan status are always read from the gym database.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/checkout' },
};

export default async function CheckoutPage() {
  const plans = await getPublicPlans();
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

  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Membership checkout</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl lg:text-6xl">
          Join <span className="text-volt">Club T3 GYM.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
          Choose a verified plan and complete the details. Payment is processed securely by the configured gateway; memberships
          activate only after the payment is verified.
        </p>
        <div className="mt-8">
          <Suspense fallback={<div className="card p-6 text-sm text-muted">Loading checkout…</div>}>
            <CheckoutClient plans={payable} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
