import type { Metadata } from 'next';
import { Suspense } from 'react';
import PaymentStatusClient from '@/components/forms/PaymentStatusClient';

export const metadata: Metadata = {
  title: 'Payment Status',
  robots: { index: false, follow: false },
  alternates: { canonical: '/payment/success' },
};

export default function PaymentSuccessPage() {
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Payment status</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          You&apos;re in. <span className="text-volt">Let&apos;s train.</span>
        </h1>
        <div className="mt-8">
          <Suspense fallback={<div className="card max-w-2xl p-6 text-sm text-muted">Checking payment…</div>}>
            <PaymentStatusClient mode="success" />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
