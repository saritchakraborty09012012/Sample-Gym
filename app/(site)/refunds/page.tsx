import type { Metadata } from 'next';
import Link from 'next/link';
import { FileText, MessageCircle, Phone } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import { getRefundPolicy } from '@/lib/content';
import { SITE } from '@/lib/site';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const policy = await getRefundPolicy();
  return {
    title: 'Refund & Cancellation Policy',
    description: policy ? 'Refund and cancellation policy for Club T3 GYM, Sector 4 Branch.' : 'Refund policy status for Club T3 GYM, Sector 4 Branch.',
    robots: policy ? { index: true, follow: true } : { index: false, follow: true },
    alternates: { canonical: '/refunds' },
  };
}

export default async function RefundsPage() {
  const policy = await getRefundPolicy();

  return (
    <>
      <PageHero
        kicker="Legal"
        title={
          <>
            Refund &amp; Cancellation <span className="text-volt">Policy.</span>
          </>
        }
        copy={
          policy
            ? 'The gym’s approved refund and cancellation policy for memberships and payments made through this website.'
            : 'The gym’s approved refund and cancellation policy is being finalised and will be published here once confirmed.'
        }
      />

      <article className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="refund-policy">
        <div className="mx-auto max-w-3xl px-4 md:px-6">
          {policy ? (
            <div className="card whitespace-pre-line p-6 text-sm leading-relaxed text-paper/90 md:p-8 md:text-base">{policy}</div>
          ) : (
            <div className="card p-6 md:p-8">
              <FileText size={28} className="text-volt" aria-hidden />
              <p className="kicker mt-4">Policy pending approval</p>
              <h2 className="display-italic mt-2 text-3xl text-paper md:text-4xl">
                The approved refund policy is not published yet.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-muted md:text-base">
                Club T3 GYM has not yet provided its final refund and cancellation terms, so this page does not state any
                entitlement or timeline. It will be replaced with the full approved policy before online payments are promoted to
                customers.
              </p>
              <div className="mt-6 rounded-2xl border border-line bg-ink/60 p-5 text-sm leading-relaxed text-muted">
                <p className="font-bold text-paper">If you have a payment question right now</p>
                <ul className="mt-2 space-y-2">
                  <li>
                    Call the gym on{' '}
                    <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
                      {SITE.phoneDisplay}
                    </a>{' '}
                    during opening hours (Mon–Sat, 6:00 AM–9:30 PM) or visit the front desk with your payment reference.
                  </li>
                  <li>
                    If money was deducted and your membership was not activated, contact the gym with your order or payment
                    reference so the team can check the transaction and process a refund to the original payment method where due.
                  </li>
                </ul>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href={SITE.phoneTel} className="btn btn-volt px-5 py-2.5 text-sm">
                  <Phone size={16} aria-hidden /> Call the gym
                </a>
                <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
                  <MessageCircle size={16} aria-hidden /> WhatsApp
                </a>
                <Link href="/contact" className="btn btn-ghost px-5 py-2.5 text-sm">
                  Contact page
                </Link>
              </div>
            </div>
          )}
        </div>
      </article>
    </>
  );
}
