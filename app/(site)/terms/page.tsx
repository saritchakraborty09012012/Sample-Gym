import type { Metadata } from 'next';
import Link from 'next/link';
import PageHero from '@/components/site/PageHero';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description:
    'Terms of use for the Club T3 GYM Sector 4 Branch website — enquiries, memberships, online payments, acceptable use, intellectual property and governing law.',
  alternates: { canonical: '/terms' },
};

const UPDATED = '25 December 2026';

export default function TermsPage() {
  return (
    <>
      <PageHero
        kicker="Legal"
        title={
          <>
            Terms of <span className="text-volt">Use.</span>
          </>
        }
        copy={`The rules for using this website and enquiring or joining online. Last updated: ${UPDATED}.`}
      />

      <article className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="terms-content">
        <div className="legal mx-auto max-w-3xl space-y-9 px-4 text-sm leading-relaxed text-muted md:px-6 md:text-base">
          <section>
            <h2>1. Accepting these terms</h2>
            <p>
              By using this website you agree to these Terms of Use and our{' '}
              <Link href="/privacy" className="text-volt underline underline-offset-2">
                Privacy Policy
              </Link>
              . If you do not agree, please do not use the site or submit the forms. These terms apply to Club T3 GYM, Sector 4
              Branch (&ldquo;the gym&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;), located at {SITE.addressLine1}, {SITE.addressLine2},{' '}
              {SITE.addressRegion}.
            </p>
          </section>

          <section>
            <h2>2. Information on this website</h2>
            <ul>
              <li>We aim to keep opening hours, address and services accurate and up to date.</li>
              <li>
                Membership plans, prices, offers, schedules and coaching options are displayed only when the gym has verified
                them. Where they are not shown, call or WhatsApp the gym for current details.
              </li>
              <li>
                The 3D reconstructions and imagery on this site are in-house illustrations and may differ from the real premises.
                They are for orientation and illustration only.
              </li>
              <li>
                Third-party names visible on nearby buildings in the city model are not reproduced; the city and building models
                are approximate.
              </li>
            </ul>
          </section>

          <section>
            <h2>3. No medical advice</h2>
            <p>
              Nothing on this website is medical or health advice. Exercise carries risk; consult a qualified doctor before
              starting any training programme, especially if you have an existing condition, are pregnant or have recently been
              injured. You train at your own risk and must follow the gym&apos;s floor instructions.
            </p>
          </section>

          <section>
            <h2>4. Enquiries and trials</h2>
            <ul>
              <li>Submitting an enquiry or trial request does not create a membership or guarantee a slot.</li>
              <li>The gym will contact you to confirm availability, timings, current plans and any requirements.</li>
              <li>Visitors under 18 should be accompanied by a parent or guardian.</li>
            </ul>
          </section>

          <section>
            <h2>5. Memberships and online payments</h2>
            <ul>
              <li>The plan, price and duration shown at checkout come from the gym&apos;s verified records. The payable amount is calculated on the server and never taken from your browser.</li>
              <li>Payments are processed by our payment gateway partner. A membership activates only after the payment is verified.</li>
              <li>
                Receipts are issued for successful payments. A GST invoice is issued only if and when the gym is registered under
                GST and has provided its GSTIN.
              </li>
              <li>
                Refunds and cancellations are handled by the gym in line with its refund policy. See our{' '}
                <Link href="/refunds" className="text-volt underline underline-offset-2">
                  Refund Policy
                </Link>{' '}
                page for the current status.
              </li>
              <li>Membership access, rules and timings at the gym are governed by the gym&apos;s on-premises terms.</li>
            </ul>
          </section>

          <section>
            <h2>6. Acceptable use</h2>
            <p>When using this website you agree not to:</p>
            <ul>
              <li>submit false details, spam or automated requests, or misuse the forms;</li>
              <li>attempt to access admin areas, interfere with the site&apos;s security or reverse-engineer protected parts;</li>
              <li>copy or redistribute the 3D models, images, code or content without permission;</li>
              <li>use the site in any way that breaks applicable law.</li>
            </ul>
          </section>

          <section>
            <h2>7. Intellectual property</h2>
            <p>
              The Club T3 GYM name and brand elements, the 3D models, renders and website design and code are
              protected by applicable intellectual property laws and remain with their respective owners. Map data on the contact
              page comes from OpenStreetMap contributors and is used under the Open Database License (ODbL).
            </p>
          </section>

          <section>
            <h2>8. Third-party links and services</h2>
            <p>
              The site links to third-party services such as WhatsApp, Instagram, Google Maps, OpenStreetMap and our payment
              gateway. Their terms and privacy policies apply to your use of those services.
            </p>
          </section>

          <section>
            <h2>9. Limitation and changes</h2>
            <p>
              The website is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. To the extent permitted by
              law, the gym is not liable for indirect or consequential losses arising from use of the website or temporary
              unavailability. We may update these terms; the &ldquo;Last updated&rdquo; date above shows the current version.
            </p>
          </section>

          <section>
            <h2>10. Governing law and contact</h2>
            <p>
              These terms are governed by the laws of India, and disputes are subject to the jurisdiction of the courts at
              Bokaro, Jharkhand. Questions? Call{' '}
              <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
                {SITE.phoneDisplay}
              </a>{' '}
              or visit the gym during opening hours.
            </p>
          </section>
        </div>
      </article>
    </>
  );
}
