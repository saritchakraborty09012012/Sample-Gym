import type { Metadata } from 'next';
import ForgotPasswordForm from '@/components/admin/ForgotPasswordForm';

export const metadata: Metadata = {
  title: 'Forgot admin password',
  description: 'Request a password reset link for a Club T3 GYM admin account.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/admin/forgot-password' },
};

export default function ForgotPasswordPage() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  );
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Staff only</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Forgot <span className="text-volt">password.</span>
        </h1>
        <div className="mt-8">
          <ForgotPasswordForm configured={supabaseConfigured} />
        </div>
      </div>
    </div>
  );
}
