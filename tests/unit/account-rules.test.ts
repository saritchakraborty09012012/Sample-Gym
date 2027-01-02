import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_KINDS,
  ACCOUNT_KIND_LABELS,
  PAYMENT_MODES,
  daysUntil,
  wrongKindMessage,
  dobProblem,
  isValidEmail,
  normalizeEmail,
  passwordProblem,
  paymentChannel,
  paymentModeLabel,
  phoneDigits10,
  restoreDaysLeft,
  restoreDeadline,
} from '@/lib/account-rules';

describe('account rules', () => {
  it('normalises and validates emails', () => {
    expect(normalizeEmail('  Admin@ClubT3Gym.local ')).toBe('admin@clubt3gym.local');
    expect(isValidEmail('Member@Example.com')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('enforces password rules', () => {
    expect(passwordProblem('short1')).toMatch(/at least 8/);
    expect(passwordProblem('abcdefgh')).toMatch(/letter and one number/);
    expect(passwordProblem('12345678')).toMatch(/letter and one number/);
    expect(passwordProblem('abcd1234')).toBeNull();
    expect(passwordProblem('a1'.repeat(40))).toMatch(/at most 72/);
  });

  it('validates dates of birth', () => {
    const now = new Date('2026-12-30T10:00:00Z');
    expect(dobProblem('', now)).toBe('Enter your date of birth.');
    expect(dobProblem('2000-02-30', now)).toBe('Enter a valid date of birth.');
    expect(dobProblem('1899-12-31', now)).toBe('Enter a valid date of birth.');
    expect(dobProblem('2026-12-31', now)).toMatch(/future/);
    expect(dobProblem('2026-12-30', now)).toBeNull();
    expect(dobProblem('1996-04-12', now)).toBeNull();
  });

  it('computes the restore window', () => {
    const now = new Date('2026-12-30T00:00:00Z');
    const deadline = restoreDeadline(now);
    expect(restoreDaysLeft(deadline, now)).toBe(30);
    // Slight clock skew (server 2 minutes ahead of the browser) must not show "31 days".
    expect(restoreDaysLeft(new Date(now.getTime() + 30 * 86_400_000 + 120_000), now)).toBe(30);
    expect(restoreDaysLeft(new Date(now.getTime() - 1000), now)).toBe(0);
    expect(restoreDaysLeft(null, now)).toBe(0);
    expect(restoreDaysLeft('not-a-date', now)).toBe(0);
    expect(restoreDaysLeft('2026-12-31T12:00:00Z', now)).toBe(2);
  });

  it('labels payment channels and modes', () => {
    expect(paymentChannel('offline')).toBe('offline');
    expect(paymentChannel('razorpay')).toBe('online');
    expect(paymentChannel(null)).toBe('online');
    expect(PAYMENT_MODES).toContain('upi');
    expect(paymentModeLabel('upi')).toBe('UPI');
    expect(paymentModeLabel('netbanking')).toBe('Net banking');
    expect(paymentModeLabel(null, 'CARD')).toBe('Card');
    expect(paymentModeLabel('wallet', null)).toBe('Wallet');
    expect(paymentModeLabel(null, null)).toBe('—');
  });

  it('counts days until a date', () => {
    const now = new Date('2026-12-30T15:30:00Z');
    expect(daysUntil('2026-12-30', now)).toBe(0);
    expect(daysUntil('2027-01-29', now)).toBe(30);
    expect(daysUntil('2026-12-25', now)).toBe(-5);
    expect(daysUntil(null, now)).toBeNull();
    expect(daysUntil('bad', now)).toBeNull();
  });

  it('counts daysUntil using the IST calendar date', () => {
    // 20:00 UTC on 30 Dec is already 31 Dec in India.
    const now = new Date('2026-12-30T20:00:00Z');
    expect(daysUntil('2026-12-30', now)).toBe(-1);
    expect(daysUntil('2026-12-31', now)).toBe(0);
    expect(daysUntil('2027-01-30', now)).toBe(30);
  });

  it('supports trainer accounts and explains wrong-kind sign-ins', () => {
    expect(ACCOUNT_KINDS).toEqual(['admin', 'member', 'trainer']);
    expect(ACCOUNT_KIND_LABELS.trainer).toBe('trainer');
    expect(wrongKindMessage('trainer', 'admin')).toMatch(/trainer account, not an admin/);
    expect(wrongKindMessage('member', 'admin')).toMatch(/member account, not an admin/);
    expect(wrongKindMessage('trainer', 'member')).toMatch(/use the trainer login/i);
    expect(wrongKindMessage('admin', 'member')).toMatch(/admin account/i);
    expect(wrongKindMessage('admin', 'trainer')).toMatch(/admin login/i);
    expect(wrongKindMessage('member', 'trainer')).toMatch(/not a trainer account/i);
  });

  it('normalises phone numbers to the last 10 digits', () => {
    expect(phoneDigits10('+91 98765 43210')).toBe('9876543210');
    expect(phoneDigits10('09876543210')).toBe('9876543210');
    expect(phoneDigits10('12345')).toBe('');
    expect(phoneDigits10(null)).toBe('');
  });
});
