'use client';

import { Nfc, ShieldCheck } from 'lucide-react';

/**
 * Animated membership card preview for the checkout page (D-046).
 * Truthful by design: Razorpay's hosted checkout owns the real card-entry form, so this graphic is a
 * clearly labelled, non-input preview only. No card numbers are collected on this page.
 */
export default function CardPreview() {
  return (
    <section data-guide-id="checkout-card-preview" aria-label="Animated payment card preview" className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="kicker">Payment window preview</p>
          <h3 className="font-display mt-1 text-xl font-bold uppercase tracking-wide text-paper">Your membership card</h3>
        </div>
        <span className="rounded-full border border-volt/45 bg-volt/10 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-wider text-volt">
          Preview only
        </span>
      </div>

      <div className="t3-card-stage mt-4" aria-hidden="true">
        <div className="t3-card-3d">
          <div className="t3-card-face t3-card-front">
            <div className="t3-card-top">
              <span className="t3-card-brand">Club T3 GYM</span>
              <span className="t3-card-kind">Member card</span>
            </div>
            <div className="t3-card-mid">
              <span className="t3-card-chip" />
              <Nfc size={20} className="text-volt/80" />
            </div>
            <div className="t3-card-num">
              <span className="t3-card-skel" />
              <span className="t3-card-skel" style={{ animationDelay: '-0.35s' }} />
              <span className="t3-card-skel" style={{ animationDelay: '-0.7s' }} />
              <span className="t3-card-skel" style={{ animationDelay: '-1.05s' }} />
            </div>
            <div className="t3-card-bottom">
              <span className="t3-card-field">
                <span className="t3-card-label">Cardholder name</span>
                <span className="t3-card-skel t3-card-skel-name" />
              </span>
              <span className="t3-card-field t3-card-field-short">
                <span className="t3-card-label">Valid thru</span>
                <span className="t3-card-skel t3-card-skel-date" style={{ animationDelay: '-0.5s' }} />
              </span>
            </div>
            <div className="t3-card-glow" />
          </div>

          <div className="t3-card-face t3-card-back">
            <div className="t3-card-stripe" />
            <div className="t3-card-sign">
              <span className="t3-card-skel t3-card-skel-sign" />
              <span className="t3-card-cvv">
                <span className="t3-card-label">CVV</span>
                <span className="t3-card-cvv-dots">•••</span>
              </span>
            </div>
            <div className="t3-card-back-foot">
              <span>Club T3 GYM · Sector 4, Bokaro</span>
              <span className="text-volt">Preview only</span>
            </div>
            <div className="t3-card-glow t3-card-glow-back" />
          </div>
        </div>
      </div>

      <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden />
        <span>
          This animated card is only a preview - no card details are entered or stored on this page. When you tap{' '}
          <span className="font-semibold text-paper">Continue to payment</span>, Razorpay&apos;s secure payment window opens for UPI, card,
          net banking or auto-pay. Enter your real details only in that secure window.
        </span>
      </p>
    </section>
  );
}
