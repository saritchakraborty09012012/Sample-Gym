import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock,
  Dumbbell,
  HeartPulse,
  MapPin,
  MessageCircle,
  MoveHorizontal,
  Phone,
  ShieldCheck,
  Sparkles,
  Trees,
  Wind,
} from 'lucide-react';
import Journey from '@/components/journey/Journey';
import Reveal from '@/components/site/Reveal';
import SectionHeading from '@/components/site/SectionHeading';
import StatusPill from '@/components/site/StatusPill';
import FaqList from '@/components/site/FaqList';
import CtaBand from '@/components/site/CtaBand';
import JsonLd from '@/components/site/JsonLd';
import { getPrograms, getPublicPlans } from '@/lib/content';
import { FAQS, GYM_AMENITIES, SITE, formatINR } from '@/lib/site';

export const dynamic = 'force-dynamic';

const TICKER = [
  'Strength & free weights',
  'Cardio strip',
  'Functional turf lane',
  'Studio & yoga enquiries',
  'Personal training enquiries',
  'Sector 4, Bokaro',
  'Open Mon–Sat · 6 AM – 9:30 PM',
];

const ZONES = [
  {
    title: 'Strength & free weights',
    tag: 'Wood-floor side',
    img: '/images/gallery/strength-zone.webp',
    alt: 'In-house 3D reconstruction of the squat rack and lifting platform on the wood-floor strength side of Club T3 GYM.',
    copy: 'Squat rack and lifting platform, dumbbell bench station and selectorised cable machines for structured, progressive work.',
    icon: Dumbbell,
  },
  {
    title: 'Cardio strip',
    tag: 'Rubber-floor side',
    img: '/images/gallery/treadmills.webp',
    alt: 'In-house 3D reconstruction of a treadmill on the rubber-floor cardio strip at Club T3 GYM.',
    copy: 'Treadmills, red spin bikes and a rower arranged along one dedicated cardio strip beside the turf lane.',
    icon: HeartPulse,
  },
  {
    title: 'Turf lane & functional',
    tag: 'Through the centre',
    img: '/images/gallery/entry-axis.webp',
    alt: 'In-house 3D reconstruction of the green turf lane under ceiling fans and blue LED coves at Club T3 GYM.',
    copy: 'A green sprint lane runs from the entry toward the back wall, with warm ceiling coves, black ceiling and white fans overhead.',
    icon: Trees,
  },
  {
    title: 'Studio & chandelier',
    tag: 'Right-hand studio',
    img: '/images/gallery/studio-zone.webp',
    alt: 'In-house 3D reconstruction of the wood-floor studio with starburst LED chandelier and mirror wall at Club T3 GYM.',
    copy: 'Warm wood flooring, mirror wall and the starburst LED chandelier — space for studio sessions, mobility and yoga enquiries.',
    icon: Sparkles,
  },
];

const STEPS = [
  {
    n: '01',
    title: 'Send an enquiry',
    copy: 'Share your name, mobile number and goal here. The team gets your details and calls you back during gym hours.',
  },
  {
    n: '02',
    title: 'Visit or ask for a trial',
    copy: 'Walk in Mon–Sat between 6:00 AM and 9:30 PM, or request a trial slot online and the gym confirms availability.',
  },
  {
    n: '03',
    title: 'Choose your plan',
    copy: 'Current plans, prices and coaching options are confirmed by the gym. Online payment opens only once plans are verified.',
  },
  {
    n: '04',
    title: 'Start training',
    copy: 'Get a floor walkthrough, learn the zones and begin your programme on the 2nd floor of Shree Mansion.',
  },
];

export default async function HomePage() {
  const [programs, plans] = await Promise.all([getPrograms(), getPublicPlans()]);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ExerciseGym',
    '@id': `${SITE.url}/#gym`,
    name: 'Club T3 GYM — Sector 4 Branch',
    alternateName: 'Club T3 GYM',
    description:
      'Gym and fitness centre on the 2nd floor of Shree Mansion, City Centre, Sector 4, Bokaro Steel City — strength, cardio, functional training, studio and yoga enquiries.',
    url: SITE.url,
    telephone: SITE.phoneE164,
    image: [`${SITE.url}/images/og-cover.jpg`, `${SITE.url}/images/gallery/shree-mansion.webp`],
    address: {
      '@type': 'PostalAddress',
      streetAddress: '2nd Floor, Shree Mansion, Plot no. A/17, City Centre, Sector 4',
      addressLocality: 'Bokaro Steel City',
      addressRegion: 'Jharkhand',
      postalCode: '827004',
      addressCountry: 'IN',
    },
    geo: { '@type': 'GeoCoordinates', latitude: SITE.geo.lat, longitude: SITE.geo.lng },
    hasMap: SITE.mapsListing,
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '06:00',
        closes: '21:30',
      },
    ],
    sameAs: [SITE.instagram, SITE.mapsListing],
    amenityFeature: GYM_AMENITIES.map((name) => ({ '@type': 'LocationFeatureSpecification', name, value: true })),
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <JsonLd data={faqLd} />

      <Journey />

      {/* ── Ticker strip ─────────────────────────────────────────────── */}
      <div className="relative overflow-hidden border-b border-line bg-volt py-2.5 text-ink" aria-hidden>
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 items-center">
              {TICKER.map((t) => (
                <span
                  key={`${copy}-${t}`}
                  className="flex items-center gap-5 whitespace-nowrap px-5 font-display text-sm font-extrabold uppercase italic tracking-[0.08em] sm:text-base"
                >
                  {t}
                  <span className="inline-block h-1.5 w-1.5 rotate-45 bg-ink" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── Intro ─────────────────────────────────────────────────────── */}
      <section id="explore" className="relative scroll-mt-20 border-b border-line bg-ink py-12 md:py-24">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end lg:gap-10">
            <Reveal>
              <SectionHeading
                kicker="2nd floor · Shree Mansion · Sector 4"
                title={
                  <>
                    Not just a gym.
                    <br />
                    A full-floor <span className="text-volt">training studio.</span>
                  </>
                }
                copy="Above Kisna Jewellers at City Centre, Club T3 GYM brings strength, cardio, functional turf and a studio floor together on one level — with a straightforward walk-in, trial and enquiry process."
              />
              <div className="mt-6 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3 md:mt-7">
                <Link href="/trial" className="btn btn-volt col-span-2 sm:col-span-1">
                  Book a free trial <ArrowRight size={17} aria-hidden />
                </Link>
                <a href={SITE.phoneTel} className="btn btn-ghost px-3 text-sm sm:px-5 sm:text-base">
                  <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
                </a>
                <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-3 text-sm sm:px-5 sm:text-base">
                  <MessageCircle size={16} aria-hidden /> WhatsApp
                </a>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <div className="card relative overflow-hidden p-5 md:p-6">
                <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-volt/10 blur-2xl" aria-hidden />
                <div className="relative flex items-center justify-between gap-3">
                  <p className="kicker">Today at the gym</p>
                  <StatusPill />
                </div>
                <dl className="relative mt-4 space-y-3.5 text-sm sm:mt-5 sm:space-y-4">
                  <div className="flex gap-3">
                    <MapPin size={18} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                    <div>
                      <dt className="font-bold text-paper">Location</dt>
                      <dd className="text-muted">
                        {SITE.addressLine1}, {SITE.addressLine2}, {SITE.addressRegion}
                      </dd>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <Clock size={18} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                    <div>
                      <dt className="font-bold text-paper">Timings</dt>
                      <dd className="text-muted">Mon–Sat: 6:00 AM – 9:30 PM · Sunday: Closed</dd>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <Wind size={18} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                    <div>
                      <dt className="font-bold text-paper">The floor</dt>
                      <dd className="text-muted">Unisex · Air-conditioned · Strength, cardio, turf lane, studio</dd>
                    </div>
                  </div>
                </dl>
                <Link
                  href="/contact"
                  className="relative mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-volt hover:underline sm:mt-5"
                >
                  Get directions &amp; map <ArrowUpRight size={15} aria-hidden />
                </Link>
              </div>
            </Reveal>
          </div>

          <p className="mt-8 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-muted md:mt-12">What&apos;s on the floor</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
            {GYM_AMENITIES.map((a, i) => (
              <Reveal
                as="li"
                key={a}
                delay={i * 40}
                className="flex items-start gap-2 rounded-xl border border-line bg-panel/50 px-3 py-2.5 text-[0.8rem] leading-snug text-paper/90 sm:items-center sm:gap-2.5 sm:px-4 sm:py-3 sm:text-sm"
              >
                <Check size={15} className="mt-[2px] shrink-0 text-volt sm:mt-0" aria-hidden /> <span>{a}</span>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Zones (swipe carousel on phones, grid on larger screens) ──── */}
      <section className="relative border-b border-line bg-ink-2/40 py-12 md:py-24">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <Reveal>
            <SectionHeading
              kicker="Inside the floor"
              title={
                <>
                  One level. <span className="text-volt">Four zones.</span>
                </>
              }
              copy="Every zone below is shown in the 3D journey above and recreated from the owner-supplied walkthrough. Renders are approximate illustrations of the real floor."
            />
            <p className="mt-4 inline-flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-muted md:hidden">
              <MoveHorizontal size={15} className="text-volt" aria-hidden /> Swipe through the zones
            </p>
          </Reveal>
          <Reveal
            delay={80}
            className="scrollbar-none -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:mt-10 md:grid md:grid-cols-2 md:gap-5 md:overflow-visible md:px-0 md:pb-0"
          >
            {ZONES.map((z, i) => (
              <article
                key={z.title}
                className="card card-hover w-[84%] shrink-0 snap-start scroll-ml-4 overflow-hidden sm:w-[58%] md:w-auto md:scroll-ml-0"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-ink">
                  <img
                    src={z.img}
                    alt={z.alt}
                    width={1600}
                    height={1000}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                  />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3 py-1 text-[0.65rem] font-bold uppercase tracking-widest text-paper backdrop-blur">
                    <z.icon size={13} className="text-volt" aria-hidden /> {z.tag}
                  </span>
                  <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-1 font-display text-[0.68rem] font-bold tracking-[0.16em] text-paper/90 backdrop-blur">
                    {String(i + 1).padStart(2, '0')} <span className="text-paper/45">/ 04</span>
                  </span>
                </div>
                <div className="p-4 md:p-6">
                  <h3 className="display-italic text-[1.7rem] text-paper md:text-3xl">{z.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted md:mt-2 md:text-base">{z.copy}</p>
                </div>
              </article>
            ))}
            <span aria-hidden className="w-px shrink-0 md:hidden" />
          </Reveal>
        </div>
      </section>

      {/* ── Programs ──────────────────────────────────────────────────── */}
      <section className="border-b border-line bg-ink py-12 md:py-24">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <Reveal>
              <SectionHeading
                kicker="What you can train"
                title={
                  <>
                    Programs for every <span className="text-volt">starting point.</span>
                  </>
                }
                copy="Strength and cardio have dedicated zones. Functional training, personal training and yoga are enquiry-led — ask the gym what is running right now."
              />
            </Reveal>
            <Reveal delay={100} className="hidden md:block">
              <Link href="/programs" className="btn btn-ghost">
                All programs <ArrowRight size={16} aria-hidden />
              </Link>
            </Reveal>
          </div>
          <Reveal
            delay={100}
            className="scrollbar-none -mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mt-8 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:mt-10 lg:grid-cols-3"
          >
            {programs.slice(0, 5).map((p) => (
              <article
                key={p.slug}
                className="card card-hover flex w-[82%] shrink-0 snap-start scroll-ml-4 flex-col p-4 sm:w-auto sm:scroll-ml-0 sm:p-5 md:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="kicker text-[0.72rem]">{p.category}</span>
                  {p.visibility === 'enquiry_only' ? (
                    <span className="rounded-full border border-orange/35 bg-orange/10 px-2.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-orange">
                      Enquiry only
                    </span>
                  ) : null}
                </div>
                <h3 className="display-italic mt-2.5 text-[1.7rem] text-paper sm:text-2xl">{p.title}</h3>
                <p className="mt-2 flex-1 text-[0.84rem] leading-relaxed text-muted sm:text-sm">{p.summary}</p>
                <Link href="/programs" className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-volt hover:underline">
                  Learn more <ArrowRight size={14} aria-hidden />
                </Link>
              </article>
            ))}
            <article className="card flex w-[82%] shrink-0 snap-start scroll-ml-4 flex-col justify-between border-volt/25 bg-gradient-to-br from-volt/10 to-transparent p-4 sm:w-auto sm:scroll-ml-0 sm:p-5 md:p-6">
              <div>
                <ShieldCheck size={26} className="text-volt" aria-hidden />
                <h3 className="display-italic mt-3 text-[1.7rem] text-paper sm:text-2xl">Not sure where to start?</h3>
                <p className="mt-2 text-[0.84rem] leading-relaxed text-muted sm:text-sm">
                  Send a quick enquiry or walk in. The gym team will point you to the right zone and confirm current timings.
                </p>
              </div>
              <Link href="/contact" className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-volt hover:underline">
                Talk to the gym <ArrowRight size={14} aria-hidden />
              </Link>
            </article>
            <span aria-hidden className="w-px shrink-0 sm:hidden" />
          </Reveal>
          <div className="mt-5 flex md:hidden">
            <Link href="/programs" className="btn btn-ghost w-full sm:w-auto">
              All programs <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      {/* ── Membership teaser ─────────────────────────────────────────── */}
      <section className="border-b border-line bg-ink-2/40 py-12 md:py-24">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="grid gap-7 lg:grid-cols-2 lg:items-center lg:gap-8">
            <Reveal>
              <SectionHeading
                kicker="Membership"
                title={
                  <>
                    Simple plans. <span className="text-volt">Confirmed before you pay.</span>
                  </>
                }
                copy="We only publish membership prices and offer terms once the gym has verified them. Until then, call or WhatsApp for the current plans — or leave your number and the team will share details."
              />
              <ul className="mt-5 space-y-2.5 text-[0.86rem] text-paper/85 sm:mt-6 sm:text-sm">
                <li className="flex gap-2.5">
                  <Check size={17} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Plans are confirmed by the gym directly.
                </li>
                <li className="flex gap-2.5">
                  <Check size={17} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Online payment opens only when verified plans and gateway keys are live.
                </li>
                <li className="flex gap-2.5">
                  <Check size={17} className="mt-0.5 shrink-0 text-volt" aria-hidden /> You can always ask for a trial slot before committing.
                </li>
              </ul>
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3 md:mt-7">
                <Link href="/membership" className="btn btn-volt">
                  Membership details <ArrowRight size={16} aria-hidden />
                </Link>
                <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                  <MessageCircle size={16} aria-hidden /> Ask on WhatsApp
                </a>
              </div>
            </Reveal>
            <Reveal delay={120}>
              {plans.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {plans.slice(0, 2).map((p) => (
                    <div key={p.id} className="card p-5 sm:p-6">
                      <p className="kicker">{p.duration_months ? `${p.duration_months} months` : 'Plan'}</p>
                      <h3 className="display-italic mt-2 text-2xl text-paper">{p.name}</h3>
                      {p.price_inr !== null ? (
                        <p className="font-display mt-3 text-4xl font-bold text-volt">{formatINR(p.price_inr)}</p>
                      ) : null}
                      <Link href={`/checkout?plan=${encodeURIComponent(p.slug)}`} className="btn btn-volt mt-5 w-full py-2.5 text-sm">
                        Join online
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="card relative overflow-hidden p-5 sm:p-6 md:p-8">
                  <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-volt/10 blur-3xl" aria-hidden />
                  <p className="kicker">Plans being finalised</p>
                  <h3 className="display-italic mt-3 text-[2rem] text-paper sm:text-3xl md:text-4xl">Prices launch soon.</h3>
                  <p className="mt-3 text-sm leading-relaxed text-muted md:text-base">
                    Membership tiers and offer terms are not published on this website yet. Share your number and the gym will
                    send the current plans, or call directly for a quick answer.
                  </p>
                  <div className="relative mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3 md:mt-6">
                    <Link href="/join" className="btn btn-volt px-5 py-2.5 text-sm">
                      Get plan details <ArrowRight size={16} aria-hidden />
                    </Link>
                    <a href={SITE.phoneTel} className="btn btn-ghost px-5 py-2.5 text-sm">
                      <Phone size={16} aria-hidden /> Call the gym
                    </a>
                  </div>
                </div>
              )}
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── How it works (timeline rows on phones, cards on larger screens) */}
      <section className="border-b border-line bg-ink py-12 md:py-24">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <Reveal>
            <SectionHeading
              kicker="How it works"
              title={
                <>
                  From first message to <span className="text-volt">first session.</span>
                </>
              }
              align="center"
            />
          </Reveal>
          <ol className="mx-auto mt-8 grid max-w-md gap-3 md:mt-10 md:max-w-none md:grid-cols-2 md:gap-4 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <Reveal
                as="li"
                key={s.n}
                delay={i * 70}
                className="card relative flex items-start gap-3.5 overflow-hidden p-4 md:block md:p-6"
              >
                <span className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-volt/40 bg-volt/10 font-display text-base font-black italic tracking-wide text-volt md:h-auto md:w-auto md:justify-start md:rounded-none md:border-0 md:bg-transparent md:p-0 md:text-sm md:tracking-[0.2em]">
                  {s.n}
                </span>
                <span
                  className="absolute -right-2 -top-4 hidden font-display text-7xl font-black italic leading-none text-white/[0.05] md:block"
                  aria-hidden
                >
                  {s.n}
                </span>
                <div className="relative">
                  <h3 className="display-italic text-[1.45rem] leading-none text-paper md:mt-3 md:text-2xl">{s.title}</h3>
                  <p className="mt-1.5 text-[0.84rem] leading-relaxed text-muted md:mt-2 md:text-sm">{s.copy}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Location strip ────────────────────────────────────────────── */}
      <section className="border-b border-line bg-ink-2/40 py-12 md:py-20">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 md:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-8">
          <Reveal>
            <p className="kicker">Find us</p>
            <h2 className="display-italic mt-3 text-[2.2rem] text-paper sm:text-5xl">
              Above Kisna Jewellers,
              <br />
              <span className="text-volt">2nd floor.</span>
            </h2>
            <p className="mt-3.5 max-w-lg text-[0.95rem] leading-relaxed text-muted sm:text-base">
              {SITE.addressLine1}, {SITE.addressLine2}, {SITE.addressRegion}. Look for Shree Mansion at City Centre, Sector 4 —
              the gym entrance is on the 2nd floor. Plus code: {SITE.plusCode}.
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3 md:mt-6">
              <a href={SITE.mapsDirections} target="_blank" rel="noopener noreferrer" className="btn btn-volt">
                <MapPin size={17} aria-hidden /> Get directions
              </a>
              <Link href="/contact" className="btn btn-ghost">
                Map &amp; contact page <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </Reveal>
          <Reveal delay={120} className="overflow-hidden rounded-2xl border border-line bg-ink">
            <img
              src="/images/gallery/shree-mansion.webp"
              alt="In-house 3D reconstruction of the Shree Mansion commercial building at City Centre, Sector 4, Bokaro Steel City."
              width={1600}
              height={1000}
              loading="lazy"
              decoding="async"
              className="aspect-[16/9] w-full object-cover sm:aspect-[16/10]"
            />
            <p className="border-t border-line px-4 py-3 text-xs text-muted">
              Approximate 3D reconstruction of Shree Mansion — for orientation only.
            </p>
          </Reveal>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section className="bg-ink py-12 md:py-24">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 md:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-10">
          <Reveal>
            <SectionHeading
              kicker="Good to know"
              title={
                <>
                  Questions, <span className="text-volt">answered.</span>
                </>
              }
              copy="Still unsure about something? Call or WhatsApp the gym — the team answers during opening hours."
            />
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3 md:mt-6">
              <a href={SITE.phoneTel} className="btn btn-ghost px-3 py-2.5 text-sm sm:px-5">
                <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
              </a>
              <Link href="/contact" className="btn btn-ghost px-3 py-2.5 text-sm sm:px-5">
                Contact us <ArrowRight size={15} aria-hidden />
              </Link>
            </div>
          </Reveal>
          <Reveal delay={100}>
            <FaqList items={FAQS} />
          </Reveal>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
