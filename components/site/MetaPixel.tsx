'use client';

import { useEffect } from 'react';
import { getTrackingConsent } from '@/lib/tracking-client';

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: (...args: unknown[]) => void;
  }
}

let pixelLoaded = false;

/**
 * Loads the Meta Pixel ONLY when NEXT_PUBLIC_META_PIXEL_ID is configured and the visitor
 * has granted tracking consent. No consent -> no script, no PageView.
 */
export default function MetaPixel() {
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  useEffect(() => {
    if (!pixelId) return;
    const boot = () => {
      if (pixelLoaded || getTrackingConsent() !== 'granted') return;
      pixelLoaded = true;
      if (!window.fbq) {
        const n = (window.fbq = function (...args: unknown[]) {
          const q = (n as unknown as { queue: unknown[][] }).queue;
          q.push(args);
        } as unknown as (...args: unknown[]) => void);
        (n as unknown as { queue: unknown[][]; loaded: boolean; version: string }).queue = [];
        (n as unknown as { loaded: boolean }).loaded = true;
        (n as unknown as { version: string }).version = '2.0';
        window._fbq = n;
      }
      if (!document.getElementById('meta-pixel-js')) {
        const s = document.createElement('script');
        s.id = 'meta-pixel-js';
        s.async = true;
        s.src = 'https://connect.facebook.net/en_US/fbevents.js';
        document.head.appendChild(s);
      }
      window.fbq?.('init', pixelId);
      window.fbq?.('track', 'PageView');
    };
    boot();
    const onConsent = () => boot();
    window.addEventListener('t3-consent', onConsent);
    return () => window.removeEventListener('t3-consent', onConsent);
  }, [pixelId]);
  return null;
}
