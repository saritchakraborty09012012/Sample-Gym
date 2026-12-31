import type { Metadata } from 'next';
import AccountClient from '@/components/account/AccountClient';

export const metadata: Metadata = {
  title: 'Member Account',
  description: 'View your Club T3 GYM plan, upcoming payment, facilities and payment history with mode and date-time.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/account' },
};

export default function AccountPage() {
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-5xl px-4 md:px-6">
        <p className="kicker">Member account</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Your membership, <span className="text-volt">in one place.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
          See your current plan, nearest upcoming payment, facilities you can avail, and every past bill with its payment mode and date-time.
        </p>
        <div className="mt-8">
          <div data-guide-id="account-dashboard">
            <AccountClient />
          </div>
        </div>
      </div>
    </div>
  );
}
