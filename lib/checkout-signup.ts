/**
 * D-064: hand-off from a successful guest checkout to the member sign-up page.
 * The guest already typed name, email and mobile at checkout; after the payment is captured the buyer
 * is auto-added to the member list, and the success page sends them to /account/signup with those
 * details pre-filled so they only create a password. Pure module (unit-testable).
 */
import { isValidEmail, normalizeEmail, phoneDigits10 } from './account-rules';

export const CHECKOUT_SIGNUP_KEY = 't3_checkout_signup';

export type CheckoutSignupHandoff = {
  order_id: string;
  email: string;
  name: string;
  phone: string;
};

/** Parse the sessionStorage hand-off written at checkout; only valid for the same order id. */
export function parseCheckoutHandoff(raw: string | null | undefined, orderId: string): CheckoutSignupHandoff | null {
  if (!raw || !orderId) return null;
  try {
    const v = JSON.parse(raw) as Partial<CheckoutSignupHandoff> | null;
    if (!v || typeof v !== 'object' || v.order_id !== orderId) return null;
    const email = normalizeEmail(String(v.email || ''));
    if (!isValidEmail(email)) return null;
    const phone = phoneDigits10(typeof v.phone === 'string' ? v.phone : '');
    const name = String(v.name || '').trim().slice(0, 80);
    return { order_id: orderId, email, name, phone };
  } catch {
    return null;
  }
}

/** Build the /account/signup URL with pre-filled email, name and 10-digit phone. */
export function signupHrefForHandoff(h: { email?: string | null; name?: string | null; phone?: string | null }): string {
  const p = new URLSearchParams();
  const email = normalizeEmail(h.email || '');
  if (email && isValidEmail(email)) p.set('email', email);
  const name = (h.name || '').trim().slice(0, 80);
  if (name) p.set('name', name);
  const phone = phoneDigits10(h.phone || '');
  if (phone) p.set('phone', phone);
  const q = p.toString();
  return q ? `/account/signup?${q}` : '/account/signup';
}

/** Read prefill values from a signup page query string (ignores anything invalid). */
export function signupPrefillFromSearch(search: string): { email: string; name: string; phone: string } {
  let sp: URLSearchParams;
  try {
    sp = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  } catch {
    return { email: '', name: '', phone: '' };
  }
  const emailRaw = normalizeEmail(sp.get('email') || '');
  const email = isValidEmail(emailRaw) ? emailRaw : '';
  const name = (sp.get('name') || '').trim().slice(0, 80);
  const phone = phoneDigits10(sp.get('phone') || '');
  return { email, name, phone };
}
