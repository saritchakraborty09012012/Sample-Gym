import { describe, expect, it } from 'vitest';
import { getOpenStatus, isValidIndianPhone } from '@/lib/hours';

/** Build a Date for a given IST wall-clock time (UTC+05:30). */
function ist(year: number, month: number, day: number, hour: number, minute = 0) {
  return new Date(Date.UTC(year, month - 1, day, hour - 5, minute - 30));
}

describe('getOpenStatus (Asia/Kolkata)', () => {
  it('reports open during Monday–Saturday gym hours', () => {
    // Monday 2026-12-28 10:00 IST
    const s = getOpenStatus(ist(2026, 12, 28, 10, 0));
    expect(s.open).toBe(true);
    expect(s.label).toBe('Open now');
  });

  it('is closed before opening at 6:00 AM', () => {
    // Saturday 2026-12-26 05:59 IST
    const s = getOpenStatus(ist(2026, 12, 26, 5, 59));
    expect(s.open).toBe(false);
    expect(s.detail).toMatch(/Opens today at 6:00 AM/);
  });

  it('opens exactly at 6:00 AM', () => {
    const s = getOpenStatus(ist(2026, 12, 26, 6, 0));
    expect(s.open).toBe(true);
  });

  it('closes exactly at 9:30 PM', () => {
    // Friday 2026-12-25 21:30 IST → next day (Saturday) opens at 6:00 AM
    const s = getOpenStatus(ist(2026, 12, 25, 21, 30));
    expect(s.open).toBe(false);
    expect(s.detail).toMatch(/Opens tomorrow at 6:00 AM/);
  });

  it('is closed all day Sunday', () => {
    const s = getOpenStatus(ist(2026, 12, 27, 12, 0));
    expect(s.open).toBe(false);
    expect(s.label).toMatch(/Sunday/);
    expect(s.detail).toMatch(/Opens Monday at 6:00 AM/);
  });

  it('Saturday after close points to Monday', () => {
    // Saturday 2026-12-26 22:00 IST → next day is Sunday (closed) so Monday
    const s = getOpenStatus(ist(2026, 12, 26, 22, 0));
    expect(s.open).toBe(false);
    expect(s.detail).toMatch(/Opens Monday at 6:00 AM/);
  });
});

describe('isValidIndianPhone', () => {
  it.each(['9876543210', '98765 43210', '+919876543210', '+91-9876543210'])('accepts %s', (v) => {
    expect(isValidIndianPhone(v)).toBe(true);
  });
  it.each(['1234567890', '98765', '98765432101', 'abc', ''])('rejects %s', (v) => {
    expect(isValidIndianPhone(v)).toBe(false);
  });
});
