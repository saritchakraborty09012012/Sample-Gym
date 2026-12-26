import { describe, expect, it } from 'vitest';
import { PLAN_FALLBACK, planDurationLabel, planPerMonth, planSavings } from '@/lib/plans';

describe('launch membership plans (D-034)', () => {
  it('defines three complete, publicly displayable plans', () => {
    expect(PLAN_FALLBACK).toHaveLength(3);
    expect(PLAN_FALLBACK.map((p) => p.slug)).toEqual(['ignite-monthly', 'momentum-quarterly', 'elite-annual']);
    expect(new Set(PLAN_FALLBACK.map((p) => p.slug)).size).toBe(3);
    expect(PLAN_FALLBACK.map((p) => p.duration_months)).toEqual([1, 3, 12]);
    expect(PLAN_FALLBACK.map((p) => p.price_inr)).toEqual([1499, 3999, 11999]);
    for (const p of PLAN_FALLBACK) {
      expect(p.active).toBe(true);
      expect(p.terms_status).toBe('VERIFIED');
      expect(p.price_inr).toBeGreaterThan(0);
      expect(p.duration_months).toBeGreaterThan(0);
      expect(p.features.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('never uses sample / placeholder / test wording in public-facing plan copy', () => {
    const publicCopy = PLAN_FALLBACK.flatMap((p) => [p.name, p.description ?? '', ...p.features]).join(' ');
    expect(publicCopy).not.toMatch(/\b(sample|placeholder|dummy|test|lorem|fake)\b/i);
  });

  it('marks the plans internally as owner-approved launch plans for the blank-fields register', () => {
    for (const p of PLAN_FALLBACK) {
      expect(p.terms_notes).toMatch(/D-034/);
      expect(p.terms_notes).toMatch(/confirm final price/i);
    }
  });

  it('computes rounded per-month pricing', () => {
    expect(PLAN_FALLBACK.map(planPerMonth)).toEqual([1499, 1333, 1000]);
    expect(planPerMonth({ duration_months: 0, price_inr: 999 })).toBeNull();
    expect(planPerMonth({ duration_months: 3, price_inr: null })).toBeNull();
  });

  it('computes savings against the monthly plan', () => {
    expect(planSavings(PLAN_FALLBACK[0], PLAN_FALLBACK)).toBe(0);
    expect(planSavings(PLAN_FALLBACK[1], PLAN_FALLBACK)).toBe(498);
    expect(planSavings(PLAN_FALLBACK[2], PLAN_FALLBACK)).toBe(5989);
    expect(planSavings(PLAN_FALLBACK[1], [])).toBe(0);
  });

  it('labels durations for cards and messages', () => {
    expect(PLAN_FALLBACK.map(planDurationLabel)).toEqual(['1 month', '3 months', '12 months']);
    expect(planDurationLabel({ duration_months: null })).toBe('Membership');
  });
});
