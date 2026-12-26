import type { Metadata } from 'next';
import AccountClient from '@/components/account/AccountClient';

export const metadata: Metadata = {
  title: 'Member Account',
  description: 'Sign in to view your Club T3 GYM membership, expiry date and receipts.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/account' },
};

export default function AccountPage() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  );
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-4xl px-4 md:px-6">
        <p className="kicker">Member account</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Your membership, <span className="text-volt">in one place.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
          Sign in with your email and password to see your plan, expiry date, payment history and renewal or cancellation options.
        </p>
        <div className="mt-8">
          <AccountClient supabaseConfigured={supabaseConfigured} />
        </div>
      </div>
    </div>
  );
}
