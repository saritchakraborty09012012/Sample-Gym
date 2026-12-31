import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import { InstagramIcon } from '@/components/site/InstagramIcon';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import StatusPill from '@/components/site/StatusPill';
import ContactForm from '@/components/forms/ContactForm';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Contact, Location & Map',
  description:
    'Visit Club T3 GYM, Sector 4 Branch — 2nd Floor, Shree Mansion, Plot no. A/17, City Centre, Sector 4, Bokaro Steel City, Jharkhand 827004 (above Kisna Jewellers). Call 086034 26251, WhatsApp or send an enquiry.',
  alternates: { canonical: '/contact' },
};

const DAYS = [
  { day: 'Monday', hours: '6:00 AM – 9:30 PM' },
  { day: 'Tuesday', hours: '6:00 AM – 9:30 PM' },
  { day: 'Wednesday', hours: '6:00 AM – 9:30 PM' },
  { day: 'Thursday', hours: '6:00 AM – 9:30 PM' },
  { day: 'Friday', hours: '6:00 AM – 9:30 PM' },
  { day: 'Saturday', hours: '6:00 AM – 9:30 PM' },
  { day: 'Sunday', hours: 'Closed' },
];

const OSM_BBOX = '86.13333,23.66333,86.15133,23.67333';
const OSM_EMBED = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(OSM_BBOX)}&layer=mapnik&marker=${SITE.geo.lat}%2C${SITE.geo.lng}`;
const OSM_LINK = `https://www.openstreetmap.org/?mlat=${SITE.geo.lat}&mlon=${SITE.geo.lng}#map=17/${SITE.geo.lat}/${SITE.geo.lng}`;

export default function ContactPage() {
  return (
    <>
      <PageHero
        kicker="Contact & location"
        title={
          <>
            Come say <span className="text-volt">hello.</span>
          </>
        }
        copy="On the 2nd floor of Shree Mansion at City Centre, Sector 4 — above Kisna Jewellers. Call, WhatsApp, or leave a message and the gym team will get back to you."
      >
        <div className="flex flex-wrap gap-3">
          <a href={SITE.phoneTel} className="btn btn-volt">
            <Phone size={17} aria-hidden /> {SITE.phoneDisplay}
          </a>
          <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            <MessageCircle size={17} aria-hidden /> WhatsApp
          </a>
          <a href={SITE.mapsDirections} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            <MapPin size={17} aria-hidden /> Directions
          </a>
        </div>
      </PageHero>

      <section className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="contact-info">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:px-6 lg:grid-cols-[1.05fr_0.95fr]">
          <Reveal>
            <div className="card overflow-hidden" data-guide-id="contact-map">
              <div className="aspect-[4/3] w-full bg-panel-2 sm:aspect-[16/10]">
                <iframe
                  title="OpenStreetMap map showing Club T3 GYM at Shree Mansion, Sector 4, Bokaro Steel City"
                  src={OSM_EMBED}
                  className="h-full w-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
              <div className="flex flex-col gap-3 border-t border-line px-5 py-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Map data ©{' '}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline hover:text-paper">
                    OpenStreetMap contributors
                  </a>{' '}
                  (ODbL). Marker is approximate to the building.
                </span>
                <a href={OSM_LINK} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 font-bold text-volt hover:underline">
                  Open larger map <ArrowUpRight size={14} aria-hidden />
                </a>
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="card p-5">
                <MapPin size={20} className="text-volt" aria-hidden />
                <h2 className="font-display mt-2.5 text-lg font-bold uppercase tracking-wide text-paper">Address</h2>
                <address className="mt-2 text-sm not-italic leading-relaxed text-muted">
                  {SITE.addressLine1}
                  <br />
                  {SITE.addressLine2}
                  <br />
                  {SITE.addressRegion}
                  <br />
                  <span className="text-paper/80">{SITE.landmark}</span>
                  <br />
                  <span className="text-xs">Plus code: {SITE.plusCode}</span>
                </address>
              </div>
              <div className="card p-5">
                <div className="flex items-center justify-between gap-2">
                  <Clock size={20} className="text-volt" aria-hidden />
                  <StatusPill />
                </div>
                <h2 className="font-display mt-2.5 text-lg font-bold uppercase tracking-wide text-paper">Opening hours</h2>
                <dl className="mt-2 space-y-1.5 text-sm">
                  {DAYS.map((d) => (
                    <div key={d.day} className="flex items-center justify-between gap-3 border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                      <dt className="text-muted">{d.day}</dt>
                      <dd className={d.hours === 'Closed' ? 'text-orange' : 'font-semibold text-paper'}>{d.hours}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs leading-relaxed text-muted/80">Hours may differ on public holidays. Please call to confirm.</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <a href={SITE.instagram} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
                <InstagramIcon size={16} aria-hidden /> {SITE.instagramHandle}
              </a>
              <a href={SITE.mapsListing} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
                <MapPin size={16} aria-hidden /> Open in Google Maps
              </a>
            </div>
          </Reveal>

          <Reveal delay={120}>
            <div className="card p-6 md:p-8" data-guide-id="contact-form">
              <p className="kicker">Send a message</p>
              <h2 className="display-italic mt-3 text-3xl text-paper md:text-4xl">
                Questions? <span className="text-volt">Write to us.</span>
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Tell us what you want to know — plans, trial slots, yoga or coaching. We will only use your details to respond
                to this enquiry.
              </p>
              <div className="mt-6">
                <ContactForm />
              </div>
              <p className="mt-4 text-xs leading-relaxed text-muted/80">
                Prefer to talk? Call{' '}
                <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
                  {SITE.phoneDisplay}
                </a>{' '}
                during gym hours, or read our{' '}
                <Link href="/privacy" className="text-volt underline underline-offset-2">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
