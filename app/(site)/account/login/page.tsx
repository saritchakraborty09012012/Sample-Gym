import type { Metadata } from 'next';
import MemberLoginForm from '@/components/account/MemberLoginForm';

export const metadata: Metadata = {
  title: 'Member Login',
  description: 'Log in to your Club T3 GYM member account to see your plan, payments and billing history.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/account/login' },
};

export default function MemberLoginPage() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  );
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-4xl px-4 md:px-6">
        <p className="kicker">Member account</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Member <span className="text-volt">log in.</span>
        </h1>
        <div className="mt-8" data-guide-id="account-login-form">
          <MemberLoginForm supabaseConfigured={supabaseConfigured} />
        </div>
      </div>
    </div>
  );
}
