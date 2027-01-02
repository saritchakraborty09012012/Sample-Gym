'use client';

import { useEffect } from 'react';

/**
 * D-058: site-wide input rules for every email and phone field (public forms, checkout, account
 * and admin dashboard). Mounted once in the root layout, so all current and future inputs of these
 * types get the same behaviour without touching each form:
 *  - email fields only ever contain lowercase characters (uppercase is converted as you type/paste);
 *  - phone fields stop at 10 digits: extra digits are ignored (the first 10 never shift/cut off from
 *    the left) and a small red "You are typing more than 10 digits." notice appears next to the field.
 * Pure helpers are exported for unit tests.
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

const nativeSetter = typeof HTMLInputElement !== 'undefined'
  ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  : undefined;

function setNativeValue(el: HTMLInputElement, value: string) {
  if (nativeSetter) nativeSetter.call(el, value);
  else el.value = value;
}

function dispatchInsert(el: HTMLInputElement, text: string) {
  if (!text) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  setNativeValue(el, next);
  const caret = start + text.length;
  if (el.selectionStart !== null) el.setSelectionRange(caret, caret);
  el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
}

const warnings = new WeakMap<HTMLInputElement, HTMLElement>();
const lastAccepted = new WeakMap<HTMLInputElement, string>();

function showPhoneWarning(el: HTMLInputElement) {
  let node = warnings.get(el);
  if (!node || !node.isConnected) {
    node = document.createElement('p');
    node.setAttribute('role', 'alert');
    node.setAttribute('data-phone-limit-warning', '1');
    node.className = 'mt-1 text-xs font-semibold';
    node.style.color = '#ef4444';
    node.textContent = PHONE_LIMIT_MESSAGE;
    el.insertAdjacentElement('afterend', node);
    warnings.set(el, node);
  }
  node.hidden = false;
}

function clearPhoneWarning(el: HTMLInputElement) {
  const node = warnings.get(el);
  if (node) node.hidden = true;
}

const INSERT_TYPES = new Set(['insertText', 'insertFromPaste', 'insertFromDrop', 'insertReplacementText']);

export default function InputRules() {
  useEffect(() => {
    function onBeforeInput(e: Event) {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || el.disabled || el.readOnly) return;
      const ev = e as InputEvent;
      if (!ev.data || !INSERT_TYPES.has(ev.inputType || '')) return;

      if (isPhoneInput(el)) {
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? start;
        const { allowed, blocked, droppedNonDigits } = limitPhoneInsert(el.value, ev.data, start, end);
        if (blocked || droppedNonDigits) {
          e.preventDefault();
          if (allowed) dispatchInsert(el, allowed);
          if (blocked) showPhoneWarning(el);
        }
        return;
      }
      // Email fields: let the browser type normally and lowercase immediately in onInput (capture),
      // before React's bubble-phase onChange sees the value. Chrome does not expose selectionStart
      // on <input type="email">, so preventing default and re-inserting text would lose the caret.
    }

    function onInput(e: Event) {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || el.disabled || el.readOnly) return;

      if (isEmailInput(el) && /[A-Z]/.test(el.value)) {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        setNativeValue(el, el.value.toLowerCase());
        if (start !== null) el.setSelectionRange(start, end ?? start);
        return;
      }

      if (isPhoneInput(el)) {
        // Fallback for autofill, mobile keyboards and programmatic input that bypass beforeinput data.
        if (digitCount(el.value) > PHONE_MAX_DIGITS) {
          const prev = lastAccepted.get(el);
          const restored = prev !== undefined && digitCount(prev) <= PHONE_MAX_DIGITS
            ? prev
            : el.value.replace(/\D/g, '').slice(0, PHONE_MAX_DIGITS);
          setNativeValue(el, restored);
          if (el.selectionStart !== null) el.setSelectionRange(restored.length, restored.length);
          showPhoneWarning(el);
          return;
        }
        lastAccepted.set(el, el.value);
        clearPhoneWarning(el);
      }
    }

    document.addEventListener('beforeinput', onBeforeInput, true);
    document.addEventListener('input', onInput, true);
    return () => {
      document.removeEventListener('beforeinput', onBeforeInput, true);
      document.removeEventListener('input', onInput, true);
    };
  }, []);

  return null;
}
