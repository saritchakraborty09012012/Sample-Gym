import type { Metadata } from 'next';
import { CalendarCheck, Clock, MessageCircle, Phone, Sparkles } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import TrialForm from '@/components/forms/TrialForm';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Book a Free Trial',
  description:
    'Request a free trial at Club T3 GYM, Sector 4 Bokaro. Send your preferred date and time — the gym team confirms availability and your slot on call. Open Mon–Sat, 6 AM–9:30 PM.',
  alternates: { canonical: '/trial' },
};

export default function TrialPage() {
  return (
    <>
      <PageHero
        kicker="Free trial"
        title={
          <>
            Try the floor <span className="text-volt">first.</span>
          </>
        }
        copy="Send a trial request with the day and time that suits you. The gym team will call you to confirm availability and the exact slot — no payment is collected here."
      />

      <section className="border-b border-line bg-ink py-14 md:py-20" data-guide-id="trial-info">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:px-6 lg:grid-cols-[0.85fr_1.15fr]">
          <Reveal>
            <p className="kicker">How a trial works</p>
            <h2 className="display-italic mt-3 text-3xl text-paper sm:text-4xl">
              Three steps. <span className="text-volt">Zero pressure.</span>
            </h2>
            <ol className="mt-6 space-y-4">
              {[
                { n: '01', t: 'Send a request', c: 'Share your name, mobile number and preferred date/time on the form.' },
                { n: '02', t: 'The gym confirms', c: 'The team calls you to confirm the slot and answer any questions about plans or timings.' },
                { n: '03', t: 'Walk in and train', c: 'Visit during your confirmed slot, meet the floor team and try the zones.' },
              ].map((s) => (
                <li key={s.n} className="card flex gap-4 p-5">
                  <span className="font-display text-lg font-black text-volt">{s.n}</span>
                  <div>
                    <h3 className="font-display text-lg font-bold uppercase tracking-wide text-paper">{s.t}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{s.c}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="card mt-6 p-5">
              <Sparkles size={20} className="text-volt" aria-hidden />
              <h3 className="font-display mt-2 text-lg font-bold uppercase tracking-wide text-paper">Good to know</h3>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed text-muted">
                <li className="flex gap-2.5">
                  <CalendarCheck size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Trials run on gym days: Monday–Saturday. The gym is closed on Sundays.
                </li>
                <li className="flex gap-2.5">
                  <Clock size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Gym hours are 6:00 AM–9:30 PM. The gym confirms which trial slots are available.
                </li>
                <li className="flex gap-2.5">
                  <Phone size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> Prefer to book on call? Dial {SITE.phoneDisplay}.
                </li>
              </ul>
              <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost mt-5 w-full py-2.5 text-sm">
                <MessageCircle size={16} aria-hidden /> Ask on WhatsApp instead
              </a>
            </div>
          </Reveal>

          <Reveal delay={120}>
            <div className="card p-6 md:p-8" data-guide-id="trial-form">
              <p className="kicker">Trial request</p>
              <h2 className="display-italic mt-3 text-3xl text-paper md:text-4xl">
                Request your <span className="text-volt">free trial.</span>
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Fields marked optional can be left blank. We only contact you about this request.
              </p>
              <div className="mt-6">
                <TrialForm />
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
