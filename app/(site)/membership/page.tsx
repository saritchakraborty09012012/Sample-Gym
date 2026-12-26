import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Clock, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import FaqList from '@/components/site/FaqList';
import CtaBand from '@/components/site/CtaBand';
import { getPublicOffers, getPublicPlans } from '@/lib/content';
import { SITE, formatINR } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Gym Membership & Plans',
  description:
    'Club T3 GYM Sector 4 Bokaro membership details. Current plans and prices are confirmed by the gym — call, WhatsApp or leave an enquiry for the latest plans, trial and offers.',
  alternates: { canonical: '/membership' },
};

const MEMBERSHIP_FAQS = [
  {
    q: 'Why are membership prices not listed here yet?',
    a: 'We only publish a plan once the gym has confirmed its price, duration and terms. Until then, call or WhatsApp the gym for the current plans — the team will share verified details with you directly.',
  },
  {
    q: 'Can I pay for membership online?',
    a: 'Online payment is switched on only after the gym confirms its plans and its payment gateway is live. If online payment is not enabled, pay at the gym or call the team to confirm the process.',
  },
  {
    q: 'What is included with a membership?',
    a: 'Membership gives access to the gym floor during opening hours — strength, cardio and turf zones. Personal training and yoga sessions may be separate or enquiry-only; ask the gym for current inclusions.',
  },
  {
    q: 'Do you have a free trial?',
    a: 'You can request a trial slot through this website or by phone. Free-trial availability and timings are confirmed by the gym directly.',
  },
  {
    q: 'Are there any annual or hidden charges?',
    a: 'Any joining fee, renewal or other charges are confirmed by the gym with your plan. This website never adds a charge that the gym has not provided.',
  },
];

export default async function MembershipPage() {
  const [plans, offers] = await Promise.all([getPublicPlans(), getPublicOffers()]);

  return (
    <>
      <PageHero
        kicker="Membership"
        title={
          <>
            Train. Transform. <span className="text-volt">Thrive.</span>
          </>
        }
        copy="A clear, honest membership process: the gym confirms the plan and price, you decide, and payment is collected only through verified channels."
      >
        <div className="flex flex-wrap gap-3">
          <a href={SITE.phoneTel} className="btn btn-volt">
            <Phone size={17} aria-hidden /> Call for current plans
          </a>
          <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            <MessageCircle size={17} aria-hidden /> WhatsApp the gym
          </a>
        </div>
      </PageHero>

      <section className="border-b border-line bg-ink py-14 md:py-20">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          {plans.length > 0 ? (
            <>
              <p className="kicker">Current plans</p>
              <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">Choose your membership.</h2>
              <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {plans.map((p, i) => (
                  <Reveal as="article" key={p.id} delay={i * 70} className="card card-hover flex flex-col p-6">
                    <p className="kicker">{p.duration_months ? `${p.duration_months} month${p.duration_months > 1 ? 's' : ''}` : 'Membership'}</p>
                    <h3 className="display-italic mt-2 text-3xl text-paper">{p.name}</h3>
                    {p.description ? <p className="mt-2 text-sm leading-relaxed text-muted">{p.description}</p> : null}
                    {p.price_inr !== null ? (
                      <p className="font-display mt-4 text-5xl font-bold text-volt">{formatINR(p.price_inr)}</p>
                    ) : null}
                    {p.joining_fee_inr ? <p className="mt-1 text-xs text-muted">Joining fee: {formatINR(p.joining_fee_inr)}</p> : null}
                    {p.features.length > 0 ? (
                      <ul className="mt-4 flex-1 space-y-2 text-sm text-muted">
                        {p.features.map((f) => (
                          <li key={f} className="flex gap-2.5">
                            <Check size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {f}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="flex-1" />
                    )}
                    {p.seats_total !== null && p.seats_total - p.seats_sold > 0 ? (
                      <p className="mt-4 text-xs font-semibold text-orange">{p.seats_total - p.seats_sold} seats left</p>
                    ) : null}
                    <Link href={`/checkout?plan=${encodeURIComponent(p.slug)}`} className="btn btn-volt mt-5 w-full">
                      Join online <ArrowRight size={16} aria-hidden />
                    </Link>
                  </Reveal>
                ))}
              </div>
            </>
          ) : (
            <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
              <Reveal>
                <p className="kicker">Plans being finalised</p>
                <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
                  Current plans &amp; prices are shared <span className="text-volt">directly by the gym.</span>
                </h2>
                <p className="mt-4 text-base leading-relaxed text-muted md:text-lg">
                  Membership tiers, durations and any launch offers are being confirmed right now. Rather than publish numbers
                  that may change, we keep this page honest: call, WhatsApp or leave your number and you will get the current
                  plan details straight from the team.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Link href="/join" className="btn btn-volt">
                    Get plan details on WhatsApp/Call <ArrowRight size={16} aria-hidden />
                  </Link>
                  <Link href="/trial" className="btn btn-ghost">
                    Request a free trial
                  </Link>
                </div>
                <div className="mt-8 grid gap-3 sm:grid-cols-2">
                  {[
                    { icon: ShieldCheck, title: 'No published guesswork', copy: 'A plan appears here only after the gym verifies price, duration and terms.' },
                    { icon: Clock, title: 'Open Mon–Sat, 6 AM–9:30 PM', copy: 'Call during gym hours for the fastest answer. Closed on Sundays.' },
                    { icon: Check, title: 'Free-trial enquiry', copy: 'Ask for a slot before you commit. The gym confirms availability.' },
                    { icon: Phone, title: 'Pay at the gym for now', copy: 'Online checkout opens only when the payment gateway is live.' },
                  ].map((c) => (
                    <div key={c.title} className="card p-5">
                      <c.icon size={20} className="text-volt" aria-hidden />
                      <h3 className="mt-2.5 text-sm font-bold text-paper">{c.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{c.copy}</p>
                    </div>
                  ))}
                </div>
              </Reveal>

              <Reveal delay={120} className="card overflow-hidden">
                <img
                  src="/images/gallery/brand-lockup.webp"
                  alt="Club T3 GYM logo lockup — CLUB T3 GYM in white and volt on a dark grid."
                  width={1600}
                  height={1000}
                  className="aspect-[16/10] w-full object-cover"
                />
                <div className="p-6">
                  <p className="kicker">What we can confirm today</p>
                  <ul className="mt-3 space-y-2.5 text-sm text-paper/90">
                    <li className="flex gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> 2nd Floor, Shree Mansion, City Centre, Sector 4, Bokaro Steel City
                    </li>
                    <li className="flex gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Open Monday–Saturday, 6:00 AM–9:30 PM (Sunday closed)
                    </li>
                    <li className="flex gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Strength, cardio, turf lane and studio floor on one level
                    </li>
                    <li className="flex gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Personal training and yoga are enquiry-only for now
                    </li>
                  </ul>
                  <a href={SITE.phoneTel} className="btn btn-ghost mt-5 w-full py-2.5 text-sm">
                    <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
                  </a>
                </div>
              </Reveal>
            </div>
          )}

          {offers.length > 0 ? (
            <div className="mt-12">
              <p className="kicker">Current offers</p>
              <div className="mt-5 grid gap-5 md:grid-cols-2">
                {offers.map((o) => (
                  <article key={o.id} className="card border-volt/30 p-6">
                    <h3 className="display-italic text-3xl text-paper">{o.title}</h3>
                    {o.description ? <p className="mt-2 text-sm leading-relaxed text-muted">{o.description}</p> : null}
                    {o.price_inr !== null ? <p className="font-display mt-3 text-4xl font-bold text-volt">{formatINR(o.price_inr)}</p> : null}
                    {o.inclusions.length > 0 ? (
                      <ul className="mt-3 space-y-2 text-sm text-muted">
                        {o.inclusions.map((f) => (
                          <li key={f} className="flex gap-2.5">
                            <Check size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {f}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {o.terms_notes ? <p className="mt-4 text-xs leading-relaxed text-muted/80">{o.terms_notes}</p> : null}
                    <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-volt mt-5 w-full py-2.5 text-sm">
                      <MessageCircle size={16} aria-hidden /> Enquire about this offer
                    </a>
                  </article>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="bg-ink py-14 md:py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:px-6 lg:grid-cols-[0.85fr_1.15fr]">
          <Reveal>
            <p className="kicker">Membership FAQ</p>
            <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
              Before you <span className="text-volt">join.</span>
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted">
              Anything else you want to check — timings, trial slots, what to bring? Call or WhatsApp the gym, or send an
              enquiry and the team will get back to you.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/contact" className="btn btn-ghost px-5 py-2.5 text-sm">
                Send an enquiry <ArrowRight size={15} aria-hidden />
              </Link>
              <a href={SITE.phoneTel} className="btn btn-ghost px-5 py-2.5 text-sm">
                <Phone size={15} aria-hidden /> {SITE.phoneDisplay}
              </a>
            </div>
          </Reveal>
          <Reveal delay={100}>
            <FaqList items={MEMBERSHIP_FAQS} />
          </Reveal>
        </div>
      </section>

      <CtaBand
        title="Ready to see the floor?"
        copy="Start with a trial or a quick call. The gym team will confirm current plans, timings and the next step."
      />
    </>
  );
}
