import { describe, expect, it } from 'vitest';
import {
  PUBLISH_STATE_LABELS,
  isoToLocalInput,
  localInputToIso,
  offerPublishState,
  planPublishState,
  publishAtProblem,
  publishState,
  rowPublishState,
  updatePublishState,
} from '@/lib/publish';

const NOW = new Date('2027-01-02T06:00:00Z'); // 11:30 IST on 2 Jan 2027
const PAST = '2027-01-01T06:00:00.000Z';
const FUTURE = '2027-01-05T06:00:00.000Z';

describe('publishState (Public switch + schedule)', () => {
  it('OFF is hidden no matter what the schedule says', () => {
    expect(publishState(false, null, NOW)).toBe('hidden');
    expect(publishState(false, PAST, NOW)).toBe('hidden');
    expect(publishState(false, FUTURE, NOW)).toBe('hidden');
  });

  it('ON with no schedule or a past schedule is public now', () => {
    expect(publishState(true, null, NOW)).toBe('public');
    expect(publishState(true, '', NOW)).toBe('public');
    expect(publishState(true, PAST, NOW)).toBe('public');
  });

  it('ON with a future schedule is scheduled (hidden until then)', () => {
    expect(publishState(true, FUTURE, NOW)).toBe('scheduled');
    // exactly now counts as released, not scheduled
    expect(publishState(true, NOW.toISOString(), NOW)).toBe('public');
  });

  it('invalid schedule strings do not keep a row scheduled forever', () => {
    expect(publishState(true, 'not-a-date', NOW)).toBe('public');
  });

  it('rowPublishState adds the ready flag', () => {
    expect(rowPublishState({ active: true, ready: true, publish_at: FUTURE }, NOW)).toBe('scheduled');
    expect(rowPublishState({ active: true, ready: false, publish_at: FUTURE }, NOW)).toBe('hidden');
    expect(rowPublishState({ active: true, ready: false }, NOW)).toBe('hidden');
    expect(rowPublishState({ active: true, ready: true }, NOW)).toBe('public');
    expect(rowPublishState({ active: false, ready: true }, NOW)).toBe('hidden');
  });

  it('has clear admin labels for every state', () => {
    expect(PUBLISH_STATE_LABELS).toEqual({ public: 'Public now', scheduled: 'Scheduled', hidden: 'Hidden from public' });
  });
});

describe('planPublishState', () => {
  const base = {
    active: true,
    terms_status: 'VERIFIED',
    price_inr: 1500,
    duration_months: 1,
    valid_from: null,
    valid_to: null,
    publish_at: null,
  };

  it('is public when ON, verified, priced, in season and released', () => {
    expect(planPublishState(base, NOW)).toBe('public');
  });

  it('is hidden when the Public switch is OFF, even if verified', () => {
    expect(planPublishState({ ...base, active: false }, NOW)).toBe('hidden');
  });

  it('is hidden when terms are not verified or price/duration missing', () => {
    expect(planPublishState({ ...base, terms_status: 'TERMS_PENDING' }, NOW)).toBe('hidden');
    expect(planPublishState({ ...base, price_inr: null }, NOW)).toBe('hidden');
    expect(planPublishState({ ...base, duration_months: null }, NOW)).toBe('hidden');
    expect(planPublishState({ ...base, price_inr: 0 }, NOW)).toBe('hidden');
    expect(planPublishState({ ...base, duration_months: 0 }, NOW)).toBe('hidden');
  });

  it('is scheduled (not hidden) when everything is ready but the release time is in the future', () => {
    expect(planPublishState({ ...base, publish_at: FUTURE }, NOW)).toBe('scheduled');
  });

  it('is hidden before valid_from and after valid_to (IST calendar date)', () => {
    expect(planPublishState({ ...base, valid_from: '2027-01-03' }, NOW)).toBe('hidden');
    expect(planPublishState({ ...base, valid_to: '2027-01-01' }, NOW)).toBe('hidden');
    expect(planPublishState({ ...base, valid_from: '2027-01-02', valid_to: '2027-01-02' }, NOW)).toBe('public');
  });

  it('treats 20:00 UTC as the next IST day for the validity window', () => {
    // 20:00 UTC on 2 Jan = 01:30 IST on 3 Jan, so valid_to 2 Jan has already ended.
    const late = new Date('2027-01-02T20:00:00Z');
    expect(planPublishState({ ...base, valid_to: '2027-01-02' }, late)).toBe('hidden');
    expect(planPublishState({ ...base, valid_to: '2027-01-03' }, late)).toBe('public');
  });
});

describe('offerPublishState', () => {
  const base = {
    active: true,
    terms_status: 'VERIFIED',
    price_inr: 2999,
    duration_months: 3,
    valid_from: '2027-01-01',
    valid_to: '2027-01-31',
    publish_at: null,
  };

  it('follows the same readiness and schedule rules as plans', () => {
    expect(offerPublishState(base, NOW)).toBe('public');
    expect(offerPublishState({ ...base, active: false }, NOW)).toBe('hidden');
    expect(offerPublishState({ ...base, terms_status: 'TERMS_PENDING' }, NOW)).toBe('hidden');
    expect(offerPublishState({ ...base, price_inr: null }, NOW)).toBe('hidden');
    expect(offerPublishState({ ...base, publish_at: FUTURE }, NOW)).toBe('scheduled');
    expect(offerPublishState({ ...base, valid_to: '2026-12-31' }, NOW)).toBe('hidden');
  });
});

describe('updatePublishState (starts_at = release, ends_at = auto-expiry)', () => {
  it('is hidden when the Public switch is OFF', () => {
    expect(updatePublishState({ active: false }, NOW)).toBe('hidden');
    expect(updatePublishState({ active: false, starts_at: FUTURE }, NOW)).toBe('hidden');
  });

  it('is public when active with no schedule', () => {
    expect(updatePublishState({ active: true }, NOW)).toBe('public');
  });

  it('is scheduled when the release time is in the future', () => {
    expect(updatePublishState({ active: true, starts_at: FUTURE }, NOW)).toBe('scheduled');
  });

  it('is expired after ends_at, and public while inside the window', () => {
    expect(updatePublishState({ active: true, ends_at: PAST }, NOW)).toBe('expired');
    expect(updatePublishState({ active: true, starts_at: PAST, ends_at: FUTURE }, NOW)).toBe('public');
    // future start wins over an end time while waiting
    expect(updatePublishState({ active: true, starts_at: FUTURE, ends_at: '2027-01-04T06:00:00.000Z' }, NOW)).toBe('scheduled');
  });
});

describe('datetime-local helpers + publishAtProblem', () => {
  it('round-trips a local datetime value through ISO', () => {
    const iso = localInputToIso('2027-01-05T18:45');
    expect(iso).toBe(new Date('2027-01-05T18:45').toISOString());
    expect(isoToLocalInput(iso)).toBe('2027-01-05T18:45');
  });

  it('returns empty strings for blank / invalid values', () => {
    expect(localInputToIso('')).toBe('');
    expect(localInputToIso('not-a-date')).toBe('');
    expect(isoToLocalInput(null)).toBe('');
    expect(isoToLocalInput('')).toBe('');
    expect(isoToLocalInput('not-a-date')).toBe('');
  });

  it('accepts blank / null / valid ISO and rejects garbage', () => {
    expect(publishAtProblem(null)).toBeNull();
    expect(publishAtProblem('')).toBeNull();
    expect(publishAtProblem(FUTURE)).toBeNull();
    expect(publishAtProblem('tomorrow-ish')).toMatch(/valid publish date/i);
  });
});
