import Link from 'next/link';
import { Clock, MapPin, Phone, MessageCircle } from 'lucide-react';
import { InstagramIcon } from '@/components/site/InstagramIcon';
import Logo from './Logo';
import { FOOTER_LINKS, SITE } from '@/lib/site';

const explore = FOOTER_LINKS.filter((l) =>
  ['/programs', '/membership', '/trainers', '/gallery', '/contact'].includes(l.href),
);
const support = [
  { href: '/updates', label: 'Updates & Notices' },
  { href: '/trial', label: 'Free Trial Enquiry' },
  { href: '/join', label: 'Membership Enquiry' },
  { href: '/account', label: 'Member Account' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Use' },
  { href: '/refunds', label: 'Refund Policy' },
];

export default function SiteFooter() {
  return (
    <footer className="border-t border-line bg-ink-2/60 pb-24 pt-14 lg:pb-10">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
              {SITE.tagline}. Sector 4 Branch — strength, cardio, functional training, studio and yoga on the 2nd floor of
              Shree Mansion, City Centre, Bokaro Steel City.
            </p>
            <p className="mt-4 flex items-start gap-2 text-sm text-muted">
              <Clock size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden />
              <span>{SITE.hoursDisplay}</span>
            </p>
          </div>
          <div>
            <h2 className="kicker">Explore</h2>
            <ul className="mt-4 space-y-2.5">
              {explore.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-paper/85 transition-colors hover:text-volt">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="kicker">Membership &amp; help</h2>
            <ul className="mt-4 space-y-2.5">
              {support.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-paper/85 transition-colors hover:text-volt">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="kicker">Visit us</h2>
            <address className="mt-4 space-y-3 text-sm not-italic text-muted">
              <p className="flex items-start gap-2">
                <MapPin size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                <span>
                  {SITE.addressLine1}
                  <br />
                  {SITE.addressLine2}
                  <br />
                  {SITE.addressRegion}
                  <br />
                  <span className="text-paper/70">{SITE.landmark}</span>
                </span>
              </p>
              <p>
                <a href={SITE.phoneTel} className="inline-flex items-center gap-2 text-paper transition-colors hover:text-volt">
                  <Phone size={16} className="text-volt" aria-hidden /> {SITE.phoneDisplay}
                </a>
              </p>
              <p className="flex flex-wrap gap-x-4 gap-y-2">
                <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-paper transition-colors hover:text-volt">
                  <MessageCircle size={16} className="text-volt" aria-hidden /> WhatsApp
                </a>
                <a href={SITE.instagram} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-paper transition-colors hover:text-volt">
                  <InstagramIcon size={16} className="text-volt" aria-hidden /> {SITE.instagramHandle}
                </a>
              </p>
            </address>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-line pt-6 text-xs leading-relaxed text-muted/80 md:flex-row md:items-center md:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE.legalName}, Bokaro. All rights reserved.
          </p>
          <p className="max-w-xl md:text-right">
            3D scenes are in-house approximate reconstructions. City geometry and road outlines include map data ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline hover:text-paper">
              OpenStreetMap contributors
            </a>{' '}
            (ODbL). Third-party tenant names are not reproduced.
          </p>
        </div>
      </div>
    </footer>
  );
}
