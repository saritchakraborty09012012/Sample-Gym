/**
 * D-058: pure helpers for the site-wide email/phone input rules.
 * The browser implementation lives in components/site/InputRules.tsx as an early inline script so
 * it attaches before React hydration; these helpers document and unit-test the same logic.
 */

export const PHONE_MAX_DIGITS = 10;
export const PHONE_LIMIT_MESSAGE = 'You are typing more than 10 digits.';

export function isPhoneInput(el: HTMLInputElement): boolean {
  return el.type === 'tel' || el.name.toLowerCase() === 'phone' || /phone/i.test(el.id) || el.autocomplete === 'tel';
}

export function isEmailInput(el: HTMLInputElement): boolean {
  return el.type === 'email' || el.name.toLowerCase() === 'email' || /email/i.test(el.id) || el.autocomplete === 'email';
}

export function digitCount(value: string): number {
  return (value.match(/\d/g) || []).length;
}

/** Digits that may still be inserted at [start, end] without exceeding 10 digits, and whether the limit was hit. */
export function limitPhoneInsert(
  current: string,
  incoming: string,
  start: number,
  end: number,
): { allowed: string; blocked: boolean; droppedNonDigits: boolean } {
  const incomingDigits = incoming.replace(/\D/g, '');
  const remainingOutside = digitCount(current.slice(0, start) + current.slice(end));
  const remaining = Math.max(0, PHONE_MAX_DIGITS - remainingOutside);
  return {
    allowed: incomingDigits.slice(0, remaining),
    blocked: incomingDigits.length > remaining,
    droppedNonDigits: /[^\d]/.test(incoming),
  };
}
