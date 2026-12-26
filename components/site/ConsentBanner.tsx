'use client';

import { useEffect, useState } from 'react';
import { getTrackingConsent, pixelConfigured, setTrackingConsent, type ConsentValue } from '@/lib/tracking-client';

/**
 * Consent banner shown only when a Meta Pixel is configured and no choice is stored yet.
 * Declining keeps the Pixel and tracking cookies off.
 */
export default function ConsentBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!pixelConfigured()) return;
    if (getTrackingConsent() === null) setShow(true);
  }, []);
  if (!show) return null;
  const choose = (v: ConsentValue) => {
    setTrackingConsent(v);
    setShow(false);
  };
  return (
    <div
      role="dialog"
      aria-label="Tracking consent"
      className="fixed bottom-20 left-3 right-3 z-[80] mx-auto max-w-2xl rounded-2xl border border-line bg-ink-2/95 p-4 text-sm text-paper shadow-2xl backdrop-blur md:bottom-5 md:flex md:items-center md:gap-4"
    >
      <p className="flex-1 leading-relaxed text-muted">
        We use optional analytics to measure our ads. Choose <span className="text-paper">Accept</span> to allow it, or{' '}
        <span className="text-paper">Decline</span> to keep analytics off. See{' '}
        <a href="/privacy" className="text-volt underline underline-offset-2">
          Privacy
        </a>
        .
      </p>
      <div className="mt-3 flex gap-2 md:mt-0">
        <button type="button" className="btn btn-ghost px-4 py-2 text-sm" onClick={() => choose('denied')}>
          Decline
        </button>
        <button type="button" className="btn btn-volt px-4 py-2 text-sm" onClick={() => choose('granted')}>
          Accept
        </button>
      </div>
    </div>
  );
}
