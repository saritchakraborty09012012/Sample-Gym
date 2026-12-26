import Link from 'next/link';
import { ArrowRight, Check, MessageCircle } from 'lucide-react';
import Reveal from '@/components/site/Reveal';
import { planDurationLabel, planPerMonth, planSavings, type Plan } from '@/lib/plans';
import { formatINR, waLink } from '@/lib/site';

/**
 * Membership plan cards shared by the home page and the Membership page.
 * Uses the real checkout when online payments are live, otherwise a direct
 * WhatsApp join message (the plan details are always shown on the page).
 */
export default function PlanGrid({
  plans,
  onlinePayments,
  showNote = true,
}: {
  plans: Plan[];
  onlinePayments: boolean;
  showNote?: boolean;
}) {
  const featuredSlug = (plans.find((p) => p.duration_months === 3) ?? plans[1])?.slug ?? null;

  return (
    <div>
      <div className="grid items-stretch gap-5 md:grid-cols-3">
        {plans.map((p, i) => {
          const months = p.duration_months;
          const price = p.price_inr;
          const perMonth = planPerMonth(p);
          const savings = planSavings(p, plans);
          const featured = p.slug === featuredSlug;
          const badge = featured ? 'Most Popular' : months && months >= 12 ? 'Best Value' : null;
          const durationLabel = planDurationLabel(p);
          const priceLabel = price !== null ? formatINR(price) : 'Price on request';
          const ctaClass = `btn mt-6 w-full py-2.5 text-sm ${featured ? 'btn-volt' : 'btn-ghost'}`;
          const waHref = waLink(
            `Hi Club T3 GYM, I want to join the ${p.name} plan (${durationLabel} - ${priceLabel}). Please share the next steps.`,
          );

          return (
            <Reveal
              as="article"
              key={p.id}
              delay={i * 80}
              className={`card card-hover relative flex flex-col overflow-hidden p-6 ${
                featured ? 'border-volt/60 ring-1 ring-volt/25' : ''
              }`}
            >
              {featured ? (
                <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-volt/15 blur-3xl" />
              ) : null}

              <div className="relative flex items-center justify-between gap-3">
                <p className="kicker">{durationLabel}</p>
                {badge ? (
                  <span
                    className={`rounded-full px-2.5 py-1 font-display text-[0.62rem] font-bold uppercase tracking-[0.14em] ${
                      featured ? 'bg-volt text-ink' : 'border border-volt/35 bg-volt/10 text-volt'
                    }`}
                  >
                    {badge}
                  </span>
                ) : null}
              </div>

              <h3 className="display-italic relative mt-3 text-[2rem] leading-none text-paper">{p.name}</h3>
              {p.description ? <p className="relative mt-2.5 text-sm leading-relaxed text-muted">{p.description}</p> : null}

              <div className="relative mt-5 flex flex-wrap items-end gap-x-2 gap-y-1">
                <p className={`font-display text-[2.6rem] font-bold leading-none ${featured ? 'text-volt' : 'text-paper'}`}>
                  {price !== null ? formatINR(price) : 'On request'}
                </p>
                {months ? (
                  <p className="pb-1 text-sm text-muted">/ {months === 1 ? 'month' : `${months} months`}</p>
                ) : null}
              </div>
              {price !== null && months && months > 1 && perMonth !== null ? (
                <p className="relative mt-2 text-sm font-semibold text-volt">
                  {formatINR(perMonth)}/month
                  {savings > 0 ? <span className="text-paper/80"> · Save {formatINR(savings)}</span> : null}
                </p>
              ) : p.joining_fee_inr ? (
                <p className="relative mt-2 text-xs text-muted">Joining fee: {formatINR(p.joining_fee_inr)}</p>
              ) : (
                <p className="relative mt-2 text-sm text-muted">Flexible monthly plan</p>
              )}
              {months && months > 1 && p.joining_fee_inr ? (
                <p className="relative mt-1 text-xs text-muted">Joining fee: {formatINR(p.joining_fee_inr)}</p>
              ) : null}

              <div className="relative my-5 border-t border-line" aria-hidden />

              {p.features.length > 0 ? (
                <ul className="relative flex-1 space-y-2.5 text-sm text-paper/85">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {f}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex-1" />
              )}

              {onlinePayments && price !== null && months ? (
                <Link href={`/checkout?plan=${encodeURIComponent(p.slug)}`} className={`relative ${ctaClass}`}>
                  Join online <ArrowRight size={16} aria-hidden />
                </Link>
              ) : (
                <a href={waHref} target="_blank" rel="noopener noreferrer" className={`relative ${ctaClass}`}>
                  Join on WhatsApp <MessageCircle size={16} aria-hidden />
                </a>
              )}
            </Reveal>
          );
        })}
      </div>

      {showNote ? (
        <p className="mt-6 text-center text-xs leading-relaxed text-muted">
          All plans include full access to the gym floor. Personal training and yoga are available on enquiry. Prices in INR.
          {onlinePayments
            ? ' Online checkout is available for these plans.'
            : ' To join today, message us on WhatsApp or visit the gym.'}
        </p>
      ) : null}
    </div>
  );
}
