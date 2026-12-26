export type Attribution = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  fbclid?: string;
  landing_page?: string;
  referrer?: string;
};

const ATTR_KEY = 't3_attribution';
const CONSENT_KEY = 't3_tracking_consent';

export function captureAttribution() {
  if (typeof window === 'undefined') return;
  try {
    const sp = new URLSearchParams(window.location.search);
    const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'] as const;
    const next: Attribution = {};
    let has = false;
    for (const k of keys) {
      const v = sp.get(k);
      if (v) {
        next[k] = v.slice(0, 180);
        has = true;
      }
    }
    if (!has) return;
    const existing = getAttribution();
    // first-touch wins for attribution, but always refresh fbclid when a new ad click arrives
    const merged: Attribution = { ...next, ...existing, ...(next.fbclid ? { fbclid: next.fbclid } : {}) };
    merged.landing_page = existing.landing_page || window.location.pathname;
    merged.referrer = existing.referrer || (document.referrer ? document.referrer.slice(0, 200) : undefined);
    window.sessionStorage.setItem(ATTR_KEY, JSON.stringify(merged));
  } catch {
    /* storage can be blocked; forms still work */
  }
}

export function getAttribution(): Attribution {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(ATTR_KEY);
    return raw ? (JSON.parse(raw) as Attribution) : {};
  } catch {
    return {};
  }
}

export type ConsentValue = 'granted' | 'denied';

export function getTrackingConsent(): ConsentValue | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

export function setTrackingConsent(v: ConsentValue) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('t3-consent', { detail: v }));
}

export function pixelConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID);
}

type Fbq = (...args: unknown[]) => void;

/** Fire a browser Pixel event only when a Pixel is configured AND tracking consent is granted. */
export function firePixel(eventName: string, eventId: string, params?: Record<string, unknown>) {
  if (!pixelConfigured()) return false;
  if (getTrackingConsent() !== 'granted') return false;
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  if (typeof fbq !== 'function') return false;
  fbq('track', eventName, params || {}, { eventID: eventId });
  return true;
}

export function newEventId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
