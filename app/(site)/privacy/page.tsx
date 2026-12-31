import type { Metadata } from 'next';
import Link from 'next/link';
import PageHero from '@/components/site/PageHero';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Club T3 GYM, Sector 4 Branch collects, uses and protects the personal details you share through this website — enquiries, trial requests, memberships and optional analytics.',
  alternates: { canonical: '/privacy' },
};

const UPDATED = '25 December 2026';

export default function PrivacyPage() {
  return (
    <>
      <PageHero
        kicker="Legal"
        title={
          <>
            Privacy <span className="text-volt">Policy.</span>
          </>
        }
        copy={`How Club T3 GYM, Sector 4 Branch handles the information you share on this website. Last updated: ${UPDATED}.`}
      />

      <article className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="privacy-content">
        <div className="legal mx-auto max-w-3xl space-y-9 px-4 text-sm leading-relaxed text-muted md:px-6 md:text-base">
          <section>
            <h2>1. Who we are</h2>
            <p>
              This website belongs to and is operated for <strong className="text-paper">Club T3 GYM, Sector 4 Branch</strong>, 2nd
              Floor, Shree Mansion, Plot no. A/17, City Centre, Sector 4, Bokaro Steel City, Jharkhand 827004, India (above
              Kisna Jewellers). For any privacy request, call us on{' '}
              <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
                {SITE.phoneDisplay}
              </a>{' '}
              during gym hours, or visit the gym in person.
            </p>
          </section>

          <section>
            <h2>2. What we collect</h2>
            <ul>
              <li>
                <strong className="text-paper">Enquiry, trial and contact forms:</strong> your name, mobile number, and — if you
                choose to share them — email address, fitness goal, interest and preferred trial date/time. Our forms also record
                that you gave consent and the time of consent.
              </li>
              <li>
                <strong className="text-paper">Membership checkout:</strong> name, mobile number, email address, chosen plan and
                payment status. Card, UPI and netbanking credentials are entered on the payment gateway&apos;s secure page and are
                never stored on our servers.
              </li>
              <li>
                <strong className="text-paper">Member account:</strong> email address, password (stored hashed by our
                authentication provider), name and phone number you add to your profile, plus your memberships and receipts.
              </li>
              <li>
                <strong className="text-paper">Technical data:</strong> IP address and basic request information used briefly to
                rate-limit forms and protect the site from abuse. We do not use IP addresses to identify you.
              </li>
              <li>
                <strong className="text-paper">Campaign attribution:</strong> if you arrive from a link with UTM tags or a
                Facebook click ID (<code>fbclid</code>), we keep those values for your browser session so an enquiry or purchase
                can be attributed to the campaign that brought you.
              </li>
            </ul>
          </section>

          <section>
            <h2>3. What we do not ask for</h2>
            <p>
              Please do not send medical records, prescriptions, identity documents or financial account numbers through our
              forms. We never ask for health or body measurements on this website, and we do not send any such information to
              advertising platforms.
            </p>
          </section>

          <section>
            <h2>4. How we use your information</h2>
            <ul>
              <li>To respond to your enquiry, confirm trial slots and share current membership details.</li>
              <li>To create and administer your membership, process payments, issue receipts and support renewals or refunds.</li>
              <li>To keep the website secure, prevent spam and maintain an audit trail for admin actions.</li>
              <li>
                To measure the performance of our advertising — <strong className="text-paper">only if you have accepted</strong>{' '}
                optional tracking in the consent banner and a Meta Pixel is configured.
              </li>
            </ul>
          </section>

          <section>
            <h2>5. Cookies and browser storage</h2>
            <ul>
              <li>
                <strong className="text-paper">Essential:</strong> session storage for campaign attribution and local storage for
                your consent choice; sign-in session storage when you log in to your member account.
              </li>
              <li>
                <strong className="text-paper">Optional advertising/analytics:</strong> Meta Pixel cookies are loaded only when a
                Pixel is configured and you choose &ldquo;Accept&rdquo;. If you choose &ldquo;Decline&rdquo;, the Pixel is not loaded
                and no advertising cookies are set by us.
              </li>
            </ul>
            <p>You can clear this storage at any time through your browser settings, which resets your consent choice.</p>
          </section>

          <section>
            <h2>6. Service providers we rely on</h2>
            <ul>
              <li>
                <strong className="text-paper">Supabase</strong> — database and account authentication hosting.
              </li>
              <li>
                <strong className="text-paper">Razorpay</strong> — payment processing, when online payments are enabled. Your use
                of the payment page is governed by Razorpay&apos;s own privacy policy.
              </li>
              <li>
                <strong className="text-paper">Meta Platforms</strong> — advertising measurement (Pixel and Conversions API) only
                when a Pixel is configured and you have consented. Only hashed contact details and event data are shared; no
                health or body information is ever sent.
              </li>
              <li>
                <strong className="text-paper">OpenStreetMap</strong> — the contact page embeds a map from openstreetmap.org, which
                receives your IP address when the map loads.
              </li>
              <li>
                <strong className="text-paper">Hosting and infrastructure providers</strong> that serve this website and store
                backups.
              </li>
            </ul>
            <p>We do not sell your personal information.</p>
          </section>

          <section>
            <h2>7. How long we keep it</h2>
            <p>
              Enquiries and trial requests are kept for as long as needed to help you and follow up, and then for routine
              record-keeping. Payment and membership records may be kept longer where required for accounting, tax or legal
              reasons. You can ask us to delete an enquiry or account that is no longer needed by calling the gym.
            </p>
          </section>

          <section>
            <h2>8. Your choices and rights</h2>
            <ul>
              <li>Access, correct or request deletion of the personal details you shared with us.</li>
              <li>Withdraw consent to be contacted about offers at any time by telling us on the phone or in person.</li>
              <li>Change your tracking choice by clearing this site&apos;s storage or using the consent banner on your next visit.</li>
            </ul>
            <p>To make a request, call {SITE.phoneDisplay} or visit the gym. We may need to confirm your identity before acting.</p>
          </section>

          <section>
            <h2>9. Children</h2>
            <p>
              This website is meant for adults. If you are under 18, please use the gym or this website only with the involvement
              and consent of a parent or guardian, who should accompany you on your visit.
            </p>
          </section>

          <section>
            <h2>10. Security</h2>
            <p>
              We use reasonable technical and organisational measures to protect your information, including encrypted
              connections, restricted admin access and server-side validation of every form. No method of transmission is
              completely secure, so please avoid sharing sensitive information through free-text fields.
            </p>
          </section>

          <section>
            <h2>11. Changes to this policy</h2>
            <p>
              We may update this policy as the website&apos;s features change. The &ldquo;Last updated&rdquo; date at the top will
              show the latest revision. Material changes will be reflected on this page before they take effect.
            </p>
          </section>

          <section>
            <h2>Related pages</h2>
            <p>
              See also our{' '}
              <Link href="/terms" className="text-volt underline underline-offset-2">
                Terms of Use
              </Link>{' '}
              and{' '}
              <Link href="/refunds" className="text-volt underline underline-offset-2">
                Refund Policy
              </Link>
              .
            </p>
          </section>
        </div>
      </article>
    </>
  );
}
