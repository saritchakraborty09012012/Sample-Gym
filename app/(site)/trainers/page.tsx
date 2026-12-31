import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, MessageCircle, UserRound } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import CtaBand from '@/components/site/CtaBand';
import { getTrainers } from '@/lib/content';
import { SITE } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Trainers & Coaching',
  description:
    'Trainer profiles at Club T3 GYM Sector 4 Bokaro are published only when real, verified and consented. Ask the gym about current coaching and personal-training options.',
  alternates: { canonical: '/trainers' },
};

export default async function TrainersPage() {
  const trainers = await getTrainers();

  return (
    <>
      <PageHero
        kicker="Trainers & coaching"
        title={
          <>
            Real coaches. <span className="text-volt">Real profiles.</span>
          </>
        }
        copy="We only publish a trainer profile once the gym has verified the person's role, experience and consent. Until then, coaching is an enquiry with the gym directly."
      />

      <section className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="trainers-list">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          {trainers.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {trainers.map((t, i) => (
                <Reveal as="article" key={t.id} delay={i * 60} className="card overflow-hidden">
                  {t.photo_url ? (
                    <img src={t.photo_url} alt={`${t.name} — ${t.role_title || 'trainer'} at Club T3 GYM`} width={800} height={800} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                  ) : (
                    <div className="flex aspect-[4/3] w-full items-center justify-center bg-panel-2" aria-hidden>
                      <UserRound size={56} className="text-muted/40" />
                    </div>
                  )}
                  <div className="p-5">
                    <div className="flex items-center gap-2">
                      <h2 className="display-italic text-2xl text-paper">{t.name}</h2>
                      <BadgeCheck size={17} className="text-volt" aria-label="Verified profile" />
                    </div>
                    {t.role_title ? <p className="mt-0.5 text-sm font-semibold text-volt">{t.role_title}</p> : null}
                    {t.specializations.length > 0 ? (
                      <p className="mt-2 text-xs uppercase tracking-wider text-muted">{t.specializations.join(' · ')}</p>
                    ) : null}
                    {t.bio ? <p className="mt-3 text-sm leading-relaxed text-muted">{t.bio}</p> : null}
                  </div>
                </Reveal>
              ))}
            </div>
          ) : (
            <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
              <Reveal>
                <p className="kicker">Profiles coming soon</p>
                <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
                  Verified trainer profiles are <span className="text-volt">on the way.</span>
                </h2>
                <p className="mt-4 text-base leading-relaxed text-muted md:text-lg">
                  Good coaches are worth introducing properly. We are collecting verified names, roles and consent before
                  publishing anyone here — no stock photos, no invented credentials.
                </p>
                <p className="mt-3 text-base leading-relaxed text-muted md:text-lg">
                  In the meantime, personal training and yoga are offered as enquiry-only services. The gym will confirm current
                  coaches, packages and timings when you get in touch.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Link href="/contact" className="btn btn-volt">
                    Ask about coaching <ArrowRight size={16} aria-hidden />
                  </Link>
                  <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                    <MessageCircle size={16} aria-hidden /> WhatsApp the gym
                  </a>
                </div>
              </Reveal>
              <Reveal delay={120} className="grid gap-4">
                {[
                  { step: '01', title: 'Personal training — enquiry only', copy: 'One-to-one coaching is available on enquiry. Packages, prices and coach assignments are confirmed by the gym directly.' },
                  { step: '02', title: 'Yoga — enquiry only', copy: 'Yoga sessions are listed on enquiry. Ask the gym for current session days, timings and instructor details.' },
                  { step: '03', title: 'General floor guidance', copy: 'Not sure how to use a machine? Ask the floor team during gym hours for a quick walkthrough before your first session.' },
                ].map((c) => (
                  <div key={c.step} className="card p-5 md:p-6">
                    <span className="font-display text-sm font-black tracking-[0.2em] text-volt">{c.step}</span>
                    <h3 className="display-italic mt-2 text-2xl text-paper">{c.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{c.copy}</p>
                  </div>
                ))}
              </Reveal>
            </div>
          )}
        </div>
      </section>

      <CtaBand title="Want coaching guidance?" copy="Tell the gym your goal and ask about current personal-training or yoga options." />
    </>
  );
}
