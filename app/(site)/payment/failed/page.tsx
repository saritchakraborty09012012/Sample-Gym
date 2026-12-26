import type { Metadata } from 'next';
import { Suspense } from 'react';
import PaymentStatusClient from '@/components/forms/PaymentStatusClient';

export const metadata: Metadata = {
  title: 'Payment Not Completed',
  robots: { index: false, follow: false },
  alternates: { canonical: '/payment/failed' },
};

export default function PaymentFailedPage() {
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Payment status</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          That didn&apos;t go <span className="text-orange">through.</span>
        </h1>
        <div className="mt-8">
          <Suspense fallback={<div className="card max-w-2xl p-6 text-sm text-muted">Checking payment…</div>}>
            <PaymentStatusClient mode="failed" />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
