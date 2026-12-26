import type { Metadata } from 'next';
import ResetPasswordForm from '@/components/admin/ResetPasswordForm';

export const metadata: Metadata = {
  title: 'Reset admin password',
  description: 'Set a new password for your Club T3 GYM admin account.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/admin/reset-password' },
};

export default function ResetPasswordPage() {
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Staff only</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Reset <span className="text-volt">password.</span>
        </h1>
        <div className="mt-8">
          <ResetPasswordForm />
        </div>
      </div>
    </div>
  );
}
