import { describe, expect, it } from 'vitest';
import {
  addMonths,
  addMonthsToDate,
  computeMembershipTerm,
  isoDate,
  istDate,
  mergeSubscriptionState,
  newMockId,
} from '@/lib/fulfillment';

describe('addMonths', () => {
  it('adds whole months to a normal date', () => {
    expect(isoDate(addMonths(new Date('2026-12-25T00:00:00Z'), 1))).toBe('2027-01-25');
    expect(isoDate(addMonths(new Date('2026-12-25T00:00:00Z'), 12))).toBe('2027-12-25');
    expect(isoDate(addMonths(new Date('2026-12-25T00:00:00Z'), 3))).toBe('2027-03-25');
  });

  it('clamps end-of-month dates to the last day of the target month', () => {
    expect(isoDate(addMonths(new Date('2026-01-31T00:00:00Z'), 1))).toBe('2026-02-28');
    expect(isoDate(addMonths(new Date('2028-01-31T00:00:00Z'), 1))).toBe('2028-02-29');
    expect(isoDate(addMonths(new Date('2026-03-31T00:00:00Z'), 1))).toBe('2026-04-30');
    expect(isoDate(addMonths(new Date('2026-08-31T10:15:00Z'), 1))).toBe('2026-09-30');
  });

  it('rolls over the year', () => {
    expect(isoDate(addMonths(new Date('2026-11-30T00:00:00Z'), 3))).toBe('2027-02-28');
    expect(isoDate(addMonths(new Date('2026-12-31T00:00:00Z'), 2))).toBe('2027-02-28');
  });

  it('does not mutate the input date', () => {
    const start = new Date('2026-01-31T00:00:00Z');
    addMonths(start, 1);
    expect(isoDate(start)).toBe('2026-01-31');
  });
});

describe('computeMembershipTerm (D-045 fulfillment rules)', () => {
  const now = new Date('2026-12-30T10:00:00Z');
  const base = { paymentPlanId: 'plan-b', durationMonths: 1, now };

  it('starts a pending membership today', () => {
    const t = computeMembershipTerm({ ...base, membershipStatus: 'pending_payment', membershipPlanId: 'plan-b', membershipExpiry: null });
    expect(t).toEqual({ action: 'start', startDate: '2026-12-30', expiryDate: '2027-01-30' });
  });

  it('extends an active renewal on the same plan from its current expiry date', () => {
    const t = computeMembershipTerm({ ...base, membershipStatus: 'active', membershipPlanId: 'plan-b', membershipExpiry: '2027-01-15' });
    expect(t.action).toBe('extend');
    expect(t.expiryDate).toBe('2027-02-15');
  });

  it('extends from today when the same plan already expired (no time restored, none lost)', () => {
    const t = computeMembershipTerm({ ...base, membershipStatus: 'expired', membershipPlanId: 'plan-b', membershipExpiry: '2026-12-01' });
    expect(t.action).toBe('extend');
    expect(t.expiryDate).toBe('2027-01-30');
  });

  it('starts a plan switch today with the new plan duration', () => {
    const t = computeMembershipTerm({
      ...base,
      durationMonths: 3,
      membershipStatus: 'active',
      membershipPlanId: 'plan-a',
      membershipExpiry: '2027-02-20',
    });
    expect(t).toEqual({ action: 'start', startDate: '2026-12-30', expiryDate: '2027-03-30' });
  });

  it('treats a pending membership as a fresh start even if a plan is already stored', () => {
    const t = computeMembershipTerm({ ...base, membershipStatus: 'pending_activation', membershipPlanId: 'plan-b', membershipExpiry: '2027-01-15' });
    expect(t.action).toBe('start');
    expect(t.expiryDate).toBe('2027-01-30');
  });

  it('clamps month-end dates (31 Jan + 1 month)', () => {
    const t = computeMembershipTerm({
      ...base,
      now: new Date('2027-01-31T10:00:00Z'),
      membershipStatus: 'pending_payment',
      membershipPlanId: null,
      membershipExpiry: null,
    });
    expect(t.expiryDate).toBe('2027-02-28');
  });
});

describe('IST calendar dates (D-045)', () => {
  it('uses the India Standard Time date (UTC+5:30), not UTC', () => {
    // 20:00 UTC on 30 Dec is 01:30 IST on 31 Dec.
    expect(istDate(new Date('2026-12-30T20:00:00Z'))).toBe('2026-12-31');
    expect(istDate(new Date('2026-12-30T18:29:59Z'))).toBe('2026-12-30');
    expect(istDate(new Date('2026-12-30T18:30:00Z'))).toBe('2026-12-31');
  });

  it('adds months to a calendar date and clamps month-end', () => {
    expect(addMonthsToDate('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsToDate('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsToDate('2026-12-31', 12)).toBe('2027-12-31');
    expect(addMonthsToDate('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonthsToDate('bad', 1)).toBe('bad');
  });

  it('computes a post-midnight IST purchase with the IST date and a full month', () => {
    const t = computeMembershipTerm({
      membershipStatus: 'pending_payment',
      membershipPlanId: null,
      membershipExpiry: null,
      paymentPlanId: 'plan-b',
      durationMonths: 1,
      now: new Date('2026-12-30T20:00:00Z'), // 31 Dec 2026, 01:30 IST
    });
    expect(t).toEqual({ action: 'start', startDate: '2026-12-31', expiryDate: '2027-01-31' });
  });
});

describe('mergeSubscriptionState (monotonic lifecycle)', () => {
  it('treats cancelled / completed as final', () => {
    expect(mergeSubscriptionState({ subscription_status: 'cancelled', auto_renew: false }, { subscriptionStatus: 'active', autoRenew: true })).toEqual({
      subscriptionStatus: 'cancelled',
      autoRenew: false,
    });
    expect(mergeSubscriptionState({ subscription_status: 'completed', auto_renew: false }, { subscriptionStatus: 'authenticated', autoRenew: true })).toEqual({
      subscriptionStatus: 'completed',
      autoRenew: false,
    });
  });

  it('never re-enables a cancel-at-cycle-end mandate from delayed/active events', () => {
    for (const inc of ['authenticated', 'activated', 'active', 'resumed', 'paused']) {
      expect(mergeSubscriptionState({ subscription_status: 'cancel_at_cycle_end', auto_renew: false }, { subscriptionStatus: inc, autoRenew: true })).toEqual({
        subscriptionStatus: 'cancel_at_cycle_end',
        autoRenew: false,
      });
    }
    expect(mergeSubscriptionState({ subscription_status: 'cancel_at_cycle_end', auto_renew: false }, { subscriptionStatus: 'cancelled', autoRenew: false })).toEqual({
      subscriptionStatus: 'cancelled',
      autoRenew: false,
    });
    expect(mergeSubscriptionState({ subscription_status: 'cancel_at_cycle_end', auto_renew: false }, { subscriptionStatus: 'halted', autoRenew: false })).toEqual({
      subscriptionStatus: 'halted',
      autoRenew: false,
    });
  });

  it('does not let delayed authenticated/activated events downgrade a live mandate', () => {
    expect(mergeSubscriptionState({ subscription_status: 'active', auto_renew: true }, { subscriptionStatus: 'authenticated', autoRenew: true })).toEqual({
      subscriptionStatus: 'active',
      autoRenew: true,
    });
    expect(mergeSubscriptionState({ subscription_status: 'active', auto_renew: true }, { subscriptionStatus: 'activated', autoRenew: true })).toEqual({
      subscriptionStatus: 'active',
      autoRenew: true,
    });
    expect(mergeSubscriptionState({ subscription_status: 'paused', auto_renew: false }, { subscriptionStatus: 'authenticated', autoRenew: true })).toEqual({
      subscriptionStatus: 'paused',
      autoRenew: false,
    });
    expect(mergeSubscriptionState({ subscription_status: 'authenticated', auto_renew: true }, { subscriptionStatus: 'activated', autoRenew: true })).toEqual({
      subscriptionStatus: 'activated',
      autoRenew: true,
    });
  });

  it('turns auto-renew off on pause/halt and back on only for explicit resume or a settled charge', () => {
    expect(mergeSubscriptionState({ subscription_status: 'active', auto_renew: true }, { subscriptionStatus: 'paused', autoRenew: true })).toEqual({
      subscriptionStatus: 'paused',
      autoRenew: false,
    });
    expect(mergeSubscriptionState({ subscription_status: 'active', auto_renew: true }, { subscriptionStatus: 'halted', autoRenew: true })).toEqual({
      subscriptionStatus: 'halted',
      autoRenew: false,
    });
    expect(mergeSubscriptionState({ subscription_status: 'paused', auto_renew: false }, { subscriptionStatus: 'resumed', autoRenew: true })).toEqual({
      subscriptionStatus: 'active',
      autoRenew: true,
    });
    expect(mergeSubscriptionState({ subscription_status: 'active', auto_renew: true }, { subscriptionStatus: 'active', autoRenew: true })).toEqual({
      subscriptionStatus: 'active',
      autoRenew: true,
    });
    expect(mergeSubscriptionState({ subscription_status: 'paused', auto_renew: false }, { subscriptionStatus: 'active', autoRenew: true })).toEqual({
      subscriptionStatus: 'active',
      autoRenew: true,
    });
  });
});

describe('newMockId', () => {
  it('prefixes and generates unique ids', () => {
    const a = newMockId('mock_order');
    const b = newMockId('mock_order');
    expect(a).toMatch(/^mock_order_[0-9a-f]{20}$/);
    expect(a).not.toBe(b);
  });
});
