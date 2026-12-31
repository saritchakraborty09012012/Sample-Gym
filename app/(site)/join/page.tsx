import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Clock, MapPin, MessageCircle, Phone, PlayCircle } from 'lucide-react';
import LeadForm from '@/components/forms/LeadForm';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Join Club T3 GYM — Sector 4, Bokaro | Membership Enquiry',
  description:
    'A new premium gym on the 2nd floor of Shree Mansion, City Centre, Sector 4, Bokaro Steel City. Strength, cardio, functional turf and studio floor. Compare membership plans, then send an enquiry for timings and trial slots.',
  alternates: { canonical: '/join' },
};

const HIGHLIGHTS = [
  { title: 'Strength & free weights', copy: 'Squat rack, lifting platform, benches and selectorised machines.' },
  { title: 'Cardio strip', copy: 'Treadmills, spin bikes and a rower on dark rubber flooring.' },
  { title: 'Turf & studio floor', copy: 'Green sprint turf lane plus a wood-floor studio with the starburst chandelier.' },
  { title: 'Open Mon–Sat, 6 AM–9:30 PM', copy: '2nd floor, Shree Mansion, City Centre — above Kisna Jewellers. Sunday closed.' },
];

const FAQ = [
  { q: 'Where exactly is the gym?', a: '2nd Floor, Shree Mansion, Plot no. A/17, City Centre, Sector 4, Bokaro Steel City, Jharkhand 827004 — above Kisna Jewellers.' },
  { q: 'What are the timings?', a: 'Monday to Saturday, 6:00 AM to 9:30 PM. Closed on Sundays.' },
  {
    q: 'How much is membership?',
    a: 'Three plans are available: Ignite at ₹1,499 for 1 month, Momentum at ₹3,999 for 3 months and Elite at ₹11,999 for 12 months. Every plan includes full access to the gym floor. See the Membership page for full details.',
  },
  { q: 'Is there a free trial?', a: 'Yes — ask for a trial slot. The gym confirms availability on call.' },
];

export default function JoinPage() {
  return (
    <>
      {/* ── Hero + form (lightweight, no 3D on this page) ─────────────── */}
      <section className="relative overflow-hidden border-b border-line bg-ink" data-guide-id="join-enquiry">
        <img
          src="/images/join-poster.webp"
          alt=""
          aria-hidden
          fetchPriority="high"
          decoding="async"
          width={1280}
          height={800}
          className="absolute inset-0 h-full w-full object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/45" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 pb-12 pt-[calc(var(--header-h)+2rem)] md:px-6 md:pb-16 md:pt-[calc(var(--header-h)+3.5rem)] lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <p className="kicker">Sector 4 · Bokaro Steel City</p>
            <h1 className="display-italic mt-3 text-5xl text-paper sm:text-6xl lg:text-7xl">
              A new premium gym in <span className="text-volt">Sector 4.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-paper/85 sm:text-lg">
              Strength, functional training, cardio and a studio floor — all on one level at Shree Mansion, City Centre. Compare
              three simple plans online, then send your details and the gym team will help you get started.
            </p>
            <ul className="mt-6 grid gap-2.5 text-sm text-paper/90 sm:grid-cols-2">
              {['2nd floor, Shree Mansion — above Kisna Jewellers', 'Strength · Cardio · Turf lane · Studio', 'Unisex & air-conditioned', 'Mon–Sat · 6:00 AM – 9:30 PM'].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {t}
                </li>
              ))}
            </ul>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/membership" className="btn btn-volt px-5 py-2.5 text-sm">
                View plans &amp; pricing <ArrowRight size={15} aria-hidden />
              </Link>
              <a href={SITE.phoneTel} className="btn btn-ghost px-5 py-2.5 text-sm">
                <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
              </a>
              <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
                <MessageCircle size={16} aria-hidden /> WhatsApp
              </a>
              <Link href="/#journey" className="btn btn-ghost px-5 py-2.5 text-sm">
                <PlayCircle size={16} aria-hidden /> Take the 3D tour
              </Link>
            </div>
          </div>

          <div id="enquire" className="card scroll-mt-24 border-volt/25 bg-ink/90 p-5 backdrop-blur md:p-7">
            <p className="kicker">Membership enquiry</p>
            <h2 className="display-italic mt-2 text-3xl text-paper sm:text-4xl">Tell us how to reach you.</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Name, mobile number and (optionally) your goal. The gym will call you to help with plans, timings and trial slots —
              no payment is collected on this page.
            </p>
            <div className="mt-5">
              <LeadForm source="meta_join" submitLabel="Get plans & trial slot" showGoal />
            </div>
          </div>
        </div>
      </section>

      {/* ── Highlights ────────────────────────────────────────────────── */}
      <section className="border-b border-line bg-ink-2/40 py-14 md:py-20" data-guide-id="join-highlights">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <p className="kicker">Why Sector 4 is talking</p>
          <h2 className="display-italic mt-3 max-w-2xl text-4xl text-paper sm:text-5xl">
            Everything you need on <span className="text-volt">one floor.</span>
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HIGHLIGHTS.map((h) => (
              <div key={h.title} className="card p-5">
                <Check size={18} className="text-volt" aria-hidden />
                <h3 className="font-display mt-2.5 text-lg font-bold uppercase tracking-wide text-paper">{h.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{h.copy}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              { src: '/images/gallery/strength-zone.webp', alt: '3D reconstruction of the squat rack and lifting platform at Club T3 GYM.' },
              { src: '/images/gallery/entry-axis.webp', alt: '3D reconstruction of the turf lane and ceiling lighting at Club T3 GYM.' },
              { src: '/images/gallery/studio-zone.webp', alt: '3D reconstruction of the studio with starburst LED chandelier at Club T3 GYM.' },
            ].map((img) => (
              <img
                key={img.src}
                src={img.src}
                alt={img.alt}
                width={1600}
                height={1000}
                loading="lazy"
                decoding="async"
                className="aspect-[16/10] w-full rounded-2xl border border-line object-cover"
              />
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">In-house 3D reconstructions (approximate illustrations of the real floor).</p>
        </div>
      </section>

      {/* ── Location + FAQ ────────────────────────────────────────────── */}
      <section className="bg-ink py-14 md:py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:px-6 lg:grid-cols-2">
          <div>
            <p className="kicker">Visit the gym</p>
            <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
              City Centre. <span className="text-volt">2nd floor.</span>
            </h2>
            <div className="card mt-6 space-y-4 p-6 text-sm">
              <p className="flex gap-3">
                <MapPin size={18} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                <span className="text-muted">
                  {SITE.addressLine1}, {SITE.addressLine2}, {SITE.addressRegion}
                  <br />
                  <span className="text-paper/85">{SITE.landmark} · Plus code {SITE.plusCode}</span>
                </span>
              </p>
              <p className="flex gap-3">
                <Clock size={18} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                <span className="text-muted">
                  Mon–Sat: 6:00 AM – 9:30 PM
                  <br />
                  <span className="text-paper/85">Sunday: Closed</span>
                </span>
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a href={SITE.mapsDirections} target="_blank" rel="noopener noreferrer" className="btn btn-volt px-5 py-2.5 text-sm">
                  Get directions <ArrowRight size={15} aria-hidden />
                </a>
                <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
                  <MessageCircle size={15} aria-hidden /> WhatsApp
                </a>
              </div>
            </div>
          </div>
          <div>
            <p className="kicker">Quick answers</p>
            <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
              Before you <span className="text-volt">ask.</span>
            </h2>
            <div className="mt-6 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-panel/60">
              {FAQ.map((f, i) => (
                <details key={f.q} className="group px-5 py-4 md:px-6" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-paper marker:hidden">
                    {f.q}
                    <span className="text-volt transition-transform group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
            <p className="mt-4 text-xs text-muted">
              Read the full{' '}
              <Link href="/membership" className="text-volt underline underline-offset-2">
                membership details
              </Link>{' '}
              or{' '}
              <Link href="/privacy" className="text-volt underline underline-offset-2">
                privacy policy
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
