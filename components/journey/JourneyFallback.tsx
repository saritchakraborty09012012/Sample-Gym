import Link from 'next/link';
import { ArrowDown, ArrowRight, Clock, MapPin, Phone } from 'lucide-react';
import { JOURNEY, SITE } from '@/lib/site';

/** Static, reduced-motion / no-WebGL version of the journey. All storyboard copy stays readable as HTML. */
export default function JourneyFallback({ reason }: { reason?: string }) {
  return (
    <section id="journey" aria-label="Club T3 GYM story" className="relative" data-guide-id="home-journey">
      <div className="relative flex min-h-[88svh] items-end overflow-hidden" data-guide-id="home-journey-stage">
        <img
          src="/images/journey-poster.webp"
          alt="Night sky above the clouds with city lights far below — Club T3 GYM 3D journey poster"
          className="absolute inset-0 h-full w-full object-cover"
          width={1600}
          height={1000}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/55 to-ink/20" aria-hidden />
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-14 pt-32 md:px-6 md:pb-20">
          <p className="kicker">Sector 4, Bokaro · Night lights above the clouds</p>
          <h1 className="display-italic mt-4 text-[17vw] leading-[0.85] text-paper sm:text-8xl lg:text-9xl">
            <span>CLUB</span> <span className="text-volt">T</span>
            <span>3</span> <span>GYM</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-paper/85 sm:text-lg">
            {SITE.tagline}. 2nd floor, Shree Mansion, City Centre — above Kisna Jewellers. Explore the story below, or jump
            straight to the gym details.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#explore" className="btn btn-volt">
              Explore the gym <ArrowDown size={17} aria-hidden />
            </a>
            <Link href="/trial" className="btn btn-ghost">
              Book a free trial <ArrowRight size={17} aria-hidden />
            </Link>
            <a href={SITE.phoneTel} className="btn btn-ghost">
              <Phone size={17} aria-hidden /> {SITE.phoneDisplay}
            </a>
          </div>
          {reason ? <p className="mt-4 text-xs text-paper/60">{reason}</p> : null}
        </div>
      </div>

      <div className="border-y border-line bg-ink-2/60 py-10">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="kicker">The 12-chapter story</p>
            <p className="text-xs text-muted">Static story view — the interactive 3D flight plays on devices that support it.</p>
          </div>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {JOURNEY.map((c, i) => (
              <li key={c.id} className="card p-5">
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold tracking-[0.2em] text-volt">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-muted">{c.name}</span>
                </div>
                <h3 className="display-italic mt-3 text-2xl text-paper">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{c.copy}</p>
                {c.cta ? (
                  <Link href={c.cta.href} className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-volt hover:underline">
                    {c.cta.label} <ArrowRight size={14} aria-hidden />
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <span className="inline-flex items-center gap-2">
              <MapPin size={15} className="text-volt" aria-hidden /> {SITE.addressShort}
            </span>
            <span className="inline-flex items-center gap-2">
              <Clock size={15} className="text-volt" aria-hidden /> {SITE.hoursDisplay}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
