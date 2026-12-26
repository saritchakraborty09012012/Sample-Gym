import { describe, expect, it } from 'vitest';
import { addMonths, isoDate, newMockId } from '@/lib/fulfillment';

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

describe('newMockId', () => {
  it('prefixes and generates unique ids', () => {
    const a = newMockId('mock_order');
    const b = newMockId('mock_order');
    expect(a).toMatch(/^mock_order_[0-9a-f]{20}$/);
    expect(a).not.toBe(b);
  });
});
