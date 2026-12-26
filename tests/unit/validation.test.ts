import { describe, expect, it } from 'vitest';
import {
  adminLeadUpdateSchema,
  adminMembershipUpdateSchema,
  adminPlanUpdateSchema,
  checkoutSchema,
  enquirySchema,
  firstIssue,
  leadSchema,
  trialSchema,
} from '@/lib/validation';

const baseLead = {
  name: 'Test Member',
  phone: '98765 43210',
  consent: true as const,
};

describe('leadSchema', () => {
  it('accepts a valid lead and normalises the phone number', () => {
    const out = leadSchema.safeParse({ ...baseLead, source: 'meta_join', goal: 'Fat loss' });
    expect(out.success).toBe(true);
    if (out.success) {
      expect(out.data.phone).toBe('9876543210');
      expect(out.data.source).toBe('meta_join');
    }
  });

  it('accepts +91 prefix and strips it only of spaces/dashes', () => {
    const out = leadSchema.safeParse({ ...baseLead, phone: '+91-9876543210' });
    expect(out.success).toBe(true);
    if (out.success) expect(out.data.phone).toBe('+919876543210');
  });

  it.each(['12345', '5876543210', '98765', 'abcdefghij', '98765432101'])('rejects invalid phone %s', (phone) => {
    const out = leadSchema.safeParse({ ...baseLead, phone });
    expect(out.success).toBe(false);
  });

  it('requires explicit consent', () => {
    const out = leadSchema.safeParse({ ...baseLead, consent: false });
    expect(out.success).toBe(false);
    if (!out.success) expect(firstIssue(out.error)).toMatch(/consent/i);
  });

  it('rejects an over-long name (min 2 / max 80)', () => {
    expect(leadSchema.safeParse({ ...baseLead, name: 'A' }).success).toBe(false);
    expect(leadSchema.safeParse({ ...baseLead, name: 'A'.repeat(81) }).success).toBe(false);
  });

  it('rejects a filled honeypot (company) and non-empty values in the field', () => {
    expect(leadSchema.safeParse({ ...baseLead, company: 'spam-bot' }).success).toBe(false);
    expect(leadSchema.safeParse({ ...baseLead, company: '' }).success).toBe(true);
  });

  it('rejects invalid optional email but allows blank', () => {
    expect(leadSchema.safeParse({ ...baseLead, email: 'not-an-email' }).success).toBe(false);
    expect(leadSchema.safeParse({ ...baseLead, email: '' }).success).toBe(true);
  });
});

describe('trialSchema', () => {
  it('accepts a preferred date and slot', () => {
    const out = trialSchema.safeParse({
      ...baseLead,
      preferred_date: '2026-12-28',
      preferred_slot: 'early_morning',
      interest: 'Strength training',
    });
    expect(out.success).toBe(true);
  });

  it('rejects malformed dates and unknown slots', () => {
    expect(trialSchema.safeParse({ ...baseLead, preferred_date: '28-12-2026' }).success).toBe(false);
    expect(trialSchema.safeParse({ ...baseLead, preferred_slot: 'midnight' }).success).toBe(false);
  });

  it('allows blank date and slot', () => {
    expect(trialSchema.safeParse({ ...baseLead, preferred_date: '', preferred_slot: '' }).success).toBe(true);
  });
});

describe('enquirySchema', () => {
  it('requires a message of at least 5 characters', () => {
    expect(enquirySchema.safeParse({ ...baseLead, message: 'hi' }).success).toBe(false);
    expect(enquirySchema.safeParse({ ...baseLead, message: 'Please share plan prices' }).success).toBe(true);
  });
});

describe('checkoutSchema', () => {
  it('accepts valid checkout payload and rejects a bad email', () => {
    const ok = checkoutSchema.safeParse({
      plan_slug: 'monthly',
      name: 'Test Member',
      phone: '9876543210',
      email: 'member@example.com',
      consent: true,
    });
    expect(ok.success).toBe(true);
    const bad = checkoutSchema.safeParse({
      plan_slug: 'monthly',
      name: 'Test Member',
      phone: '9876543210',
      email: 'nope',
      consent: true,
    });
    expect(bad.success).toBe(false);
  });
});

describe('admin schemas', () => {
  it('validates lead status enum and plan terms status', () => {
    expect(adminLeadUpdateSchema.safeParse({ status: 'contacted', notes: 'Called' }).success).toBe(true);
    expect(adminLeadUpdateSchema.safeParse({ status: 'bogus' }).success).toBe(false);
    expect(
      adminPlanUpdateSchema.safeParse({ slug: 'monthly', name: 'Monthly', price_inr: 1000, terms_status: 'VERIFIED' }).success,
    ).toBe(true);
    expect(adminPlanUpdateSchema.safeParse({ slug: 'monthly', name: 'Monthly', terms_status: 'LIVE' }).success).toBe(false);
  });

  it('validates membership actions and uuid id', () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect(adminMembershipUpdateSchema.safeParse({ id, action: 'refund', notes: 'Goodwill' }).success).toBe(true);
    expect(adminMembershipUpdateSchema.safeParse({ id: 'not-a-uuid', action: 'refund' }).success).toBe(false);
    expect(adminMembershipUpdateSchema.safeParse({ id, action: 'delete' }).success).toBe(false);
  });
});
