import type { Metadata } from 'next';
import AdminClient from '@/components/admin/AdminClient';

export const metadata: Metadata = {
  title: 'Admin Panel',
  description: 'Staff admin panel for Club T3 GYM, Sector 4 Branch.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/admin' },
};

export default function AdminPage() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  );
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="kicker">Staff only</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Gym <span className="text-volt">admin.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
          Manage leads, trials, enquiries, memberships, payments, plans, offers, trainers, gallery and exports. Access is
          restricted to admin accounts, and every change is logged.
        </p>
        <div className="mt-8">
          <AdminClient supabaseConfigured={supabaseConfigured} />
        </div>
      </div>
    </div>
  );
}
