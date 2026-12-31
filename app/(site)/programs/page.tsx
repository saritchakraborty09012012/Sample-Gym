import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Clock, MessageCircle } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import CtaBand from '@/components/site/CtaBand';
import { getPrograms } from '@/lib/content';
import { SITE } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Programs & Training Zones',
  description:
    'Strength training, cardio, functional training, personal training and yoga enquiries at Club T3 GYM, Sector 4 Bokaro. See the zones, who each suits and how to ask about timings.',
  alternates: { canonical: '/programs' },
};

const SUITS: Record<string, string[]> = {
  'strength-training': ['Anyone building strength or muscle with free weights and machines', 'Members who want a structured, progressive plan', 'Beginners after a floor induction'],
  'cardio-workouts': ['Members working on stamina and conditioning', 'Warm-ups before a strength session', 'Low-impact steady-state sessions on the spin bikes or rower'],
  'functional-training': ['Members training athletic movement and conditioning', 'Sprint and agility work on the turf lane', 'Full-body finishers with the rower'],
  'personal-training': ['Members who want one-to-one coaching', 'Anyone returning after a long break', 'People who prefer guided form and programming'],
  yoga: ['Members looking for mobility and flexibility work', 'Anyone who prefers a calmer, studio-based session', 'Members adding recovery to a strength or cardio routine'],
};

export default async function ProgramsPage() {
  const programs = await getPrograms();

  return (
    <>
      <PageHero
        kicker="Programs"
        title={
          <>
            Train with <span className="text-volt">purpose.</span>
          </>
        }
        copy="Club T3 GYM, Sector 4 Branch is laid out as distinct training zones on one floor. Here is what each zone is for and how to ask about timings and coaching."
      >
        <div className="flex flex-wrap gap-3">
          <Link href="/trial" className="btn btn-volt">
            Book a free trial <ArrowRight size={17} aria-hidden />
          </Link>
          <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            <MessageCircle size={17} aria-hidden /> Ask about timings
          </a>
        </div>
      </PageHero>

      <section className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="programs-list">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="grid gap-5 md:grid-cols-2">
            {programs.map((p, i) => {
              const suits = SUITS[p.slug] || ['Ask the gym whether this programme fits your goal'];
              const enquiryOnly = p.visibility === 'enquiry_only';
              return (
                <Reveal as="article" key={p.slug} delay={(i % 2) * 70} className="card card-hover flex flex-col p-6 md:p-7">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="kicker">{p.category}</span>
                    {enquiryOnly ? (
                      <span className="rounded-full border border-orange/35 bg-orange/10 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-orange">
                        Enquiry only
                      </span>
                    ) : (
                      <span className="rounded-full border border-volt/30 bg-volt/10 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-volt">
                        Listed by the gym
                      </span>
                    )}
                  </div>
                  <h2 className="display-italic mt-3 text-3xl text-paper md:text-4xl">{p.title}</h2>
                  <p className="mt-2 text-base font-semibold text-paper/90">{p.summary}</p>
                  <p className="mt-3 text-sm leading-relaxed text-muted md:text-base">{p.details}</p>

                  <div className="mt-5 border-t border-line pt-5">
                    <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-paper/80">Who it suits</h3>
                    <ul className="mt-2.5 space-y-2 text-sm text-muted">
                      {suits.map((s) => (
                        <li key={s} className="flex gap-2.5">
                          <Check size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {s}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm">
                    <span className="inline-flex items-center gap-2 text-muted">
                      <Clock size={15} className="text-volt" aria-hidden />
                      {enquiryOnly ? 'Timings & packages: confirmed by the gym' : 'Floor timings: Mon–Sat, 6 AM–9:30 PM'}
                    </span>
                    <Link href={enquiryOnly ? '/contact' : '/trial'} className="inline-flex items-center gap-1.5 font-bold text-volt hover:underline">
                      {enquiryOnly ? 'Enquire now' : 'Try this zone'} <ArrowRight size={14} aria-hidden />
                    </Link>
                  </div>
                </Reveal>
              );
            })}
          </div>

          <Reveal className="card mt-8 border-volt/20 p-6 text-sm leading-relaxed text-muted md:p-7">
            <p className="kicker">A note on timings &amp; coaching</p>
            <p className="mt-2 max-w-3xl">
              The gym floor is open Monday to Saturday, 6:00 AM–9:30 PM and closed on Sundays. Batch timings for personal
              training and yoga, coach availability and any programme fees are confirmed by the gym directly — this website
              does not publish unconfirmed schedules or prices. Call {SITE.phoneDisplay} to ask.
            </p>
          </Reveal>
        </div>
      </section>

      <CtaBand title="Pick a zone. Start with a trial." />
    </>
  );
}
