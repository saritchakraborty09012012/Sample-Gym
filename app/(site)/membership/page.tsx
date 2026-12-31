import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarCheck, Check, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import PlanGrid from '@/components/site/PlanGrid';
import FaqList from '@/components/site/FaqList';
import CtaBand from '@/components/site/CtaBand';
import { getPublicOffers, getPublicPlans } from '@/lib/content';
import { getPaymentsMode } from '@/lib/payments';
import { SITE, formatINR } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Gym Membership & Plans - Ignite, Momentum & Elite',
  description:
    'Club T3 GYM Sector 4 Bokaro membership plans: Ignite at ₹1,499 for 1 month, Momentum at ₹3,999 for 3 months and Elite at ₹11,999 for 12 months. Every plan includes full access to strength, cardio, turf and studio.',
  alternates: { canonical: '/membership' },
};

const MEMBERSHIP_FAQS = [
  {
    q: 'How much is a Club T3 GYM membership?',
    a: 'Three plans are available: Ignite at ₹1,499 for 1 month, Momentum at ₹3,999 for 3 months and Elite at ₹11,999 for 12 months. Every plan includes full access to the strength, cardio, turf and studio floor. Message the team on WhatsApp if you want help choosing.',
  },
  {
    q: 'Can I pay for membership online?',
    a: 'Online checkout on this website opens once the payment gateway is live. Until then, join on WhatsApp or at the gym desk and the team will confirm your slot and payment option. Never send money to any link that is not from the gym.',
  },
  {
    q: 'What is included with a membership?',
    a: 'Every plan gives you full access to the gym floor during opening hours - the strength zone, cardio strip, functional turf lane and studio. The gym is unisex and air-conditioned. Ask the team separately about personal training and yoga.',
  },
  {
    q: 'Do you have a free trial?',
    a: 'You can request a trial slot through this website or by phone. Free-trial availability and timings are confirmed by the gym directly.',
  },
  {
    q: 'Are there any hidden charges?',
    a: 'The price on each plan is the fee for that plan. Any joining fee, offer or renewal charge is confirmed with you before you pay. This website never adds a charge that the gym has not provided.',
  },
];

const INCLUDED = [
  {
    icon: CalendarCheck,
    title: 'Try before you join',
    copy: 'Ask for a trial slot before you commit. The gym confirms availability and timings directly.',
  },
  {
    icon: ShieldCheck,
    title: 'Clear, simple pricing',
    copy: 'Every plan shows the full price, duration and what is included - no guesswork at the desk.',
  },
  {
    icon: MessageCircle,
    title: 'Join in minutes',
    copy: 'Message us on WhatsApp or walk in during gym hours. The team helps you pick the right plan.',
  },
];

export default async function MembershipPage() {
  const [plans, offers] = await Promise.all([getPublicPlans(), getPublicOffers()]);
  const onlinePayments = getPaymentsMode() !== 'disabled';

  return (
    <>
      <PageHero
        kicker="Membership"
        title={
          <>
            Train. Transform. <span className="text-volt">Thrive.</span>
          </>
        }
        copy="Three simple plans. Full access to every zone. Pick what fits your routine and join at the gym or on WhatsApp in minutes."
      >
        <div className="flex flex-wrap gap-3">
          <Link href="#plans" className="btn btn-volt">
            View plans <ArrowRight size={17} aria-hidden />
          </Link>
          <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            <MessageCircle size={17} aria-hidden /> WhatsApp the gym
          </a>
        </div>
      </PageHero>

      <section id="plans" className="scroll-mt-24 border-b border-line bg-ink py-14 md:py-20" data-guide-id="membership-plans">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <Reveal>
              <p className="kicker">Membership plans</p>
              <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">Choose your membership.</h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted md:text-lg">
                Every plan unlocks the full floor - strength, cardio, turf lane and studio. The longer you commit, the lower
                your monthly cost.
              </p>
            </Reveal>
            <Reveal delay={100} className="flex shrink-0 items-center gap-2 text-sm text-muted">
              <Phone size={16} className="text-volt" aria-hidden />
              <span>
                Prefer to talk?{' '}
                <a href={SITE.phoneTel} className="font-semibold text-paper transition-colors hover:text-volt">
                  {SITE.phoneDisplay}
                </a>
              </span>
            </Reveal>
          </div>

          <div className="mt-8 md:mt-10">
            {plans.length > 0 ? (
              <PlanGrid plans={plans} onlinePayments={onlinePayments} />
            ) : (
              <div className="card p-6 md:p-8">
                <p className="kicker">Plans</p>
                <h3 className="display-italic mt-3 text-3xl text-paper sm:text-4xl">Join the floor today.</h3>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted md:text-base">
                  Message the gym on WhatsApp or visit the desk during opening hours and the team will help you pick the right
                  plan.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-volt">
                    <MessageCircle size={16} aria-hidden /> WhatsApp the gym
                  </a>
                  <a href={SITE.phoneTel} className="btn btn-ghost">
                    <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {INCLUDED.map((c, i) => (
              <Reveal key={c.title} delay={i * 80} className="card p-5">
                <c.icon size={20} className="text-volt" aria-hidden />
                <h3 className="mt-2.5 text-sm font-bold text-paper">{c.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{c.copy}</p>
              </Reveal>
            ))}
          </div>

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

      <section className="bg-ink py-14 md:py-20" data-guide-id="membership-faq">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:px-6 lg:grid-cols-[0.85fr_1.15fr]">
          <Reveal>
            <p className="kicker">Membership FAQ</p>
            <h2 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
              Before you <span className="text-volt">join.</span>
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted">
              Anything else you want to check - timings, trial slots, what to bring? Call or WhatsApp the gym, or send an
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
        copy="Start with a trial or a quick call. The gym team will confirm timings, help you pick a plan and get you started."
      />
    </>
  );
}
