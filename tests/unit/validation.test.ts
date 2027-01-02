import { describe, expect, it } from 'vitest';
import {
  adminLeadUpdateSchema,
  adminMembershipUpdateSchema,
  adminOfferUpdateSchema,
  adminPlanUpdateSchema,
  checkoutSchema,
  enquirySchema,
  firstIssue,
  leadSchema,
  memberActionSchema,
  trainerSchema,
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

describe('D-063 publish_at on plans and offers', () => {
  it('accepts blank, null and valid ISO publish times for plans', () => {
    const base = { slug: 'monthly', name: 'Monthly', price_inr: 1000, terms_status: 'VERIFIED' };
    expect(adminPlanUpdateSchema.safeParse(base).success).toBe(true);
    expect(adminPlanUpdateSchema.safeParse({ ...base, publish_at: null }).success).toBe(true);
    expect(adminPlanUpdateSchema.safeParse({ ...base, publish_at: '' }).success).toBe(true);
    expect(adminPlanUpdateSchema.safeParse({ ...base, publish_at: '2027-01-05T12:00:00.000Z' }).success).toBe(true);
    expect(adminPlanUpdateSchema.safeParse({ ...base, publish_at: 'not-a-date' }).success).toBe(false);
  });

  it('validates offers including publish_at and inclusions as a string array', () => {
    const base = { title: 'New Year Offer', terms_status: 'VERIFIED', active: true };
    expect(adminOfferUpdateSchema.safeParse(base).success).toBe(true);
    expect(adminOfferUpdateSchema.safeParse({ ...base, publish_at: '2027-01-05T12:00:00.000Z', inclusions: ['Free PT session', 'Diet plan'] }).success).toBe(true);
    expect(adminOfferUpdateSchema.safeParse({ ...base, publish_at: 'soon' }).success).toBe(false);
    expect(adminOfferUpdateSchema.safeParse({ ...base, inclusions: ['ok', 42] }).success).toBe(false);
    expect(adminOfferUpdateSchema.safeParse({ ...base, inclusions: Array.from({ length: 13 }, (_, i) => `Item ${i}`) }).success).toBe(false);
  });
});

describe('D-061 trainer schema (login email + Add to admin)', () => {
  const base = { name: 'Coach Ravi', verified: false, active: true };

  it('accepts a public profile with no email and no admin access', () => {
    const out = trainerSchema.safeParse(base);
    expect(out.success).toBe(true);
    if (out.success) expect(out.data.email).toBeUndefined();
  });

  it('normalises the login email and accepts admin fields', () => {
    const out = trainerSchema.safeParse({
      ...base,
      email: '  Coach@Example.COM ',
      add_to_admin: true,
      is_super_admin: false,
      permissions: ['trainers.view', 'trainers.edit'],
      photo_url: 'https://cdn.example.com/coach.jpg',
    });
    expect(out.success).toBe(true);
    if (out.success) {
      expect(out.data.email).toBe('coach@example.com');
      expect(out.data.add_to_admin).toBe(true);
    }
  });

  it('rejects invalid emails, blank names and unsafe photo URLs', () => {
    expect(trainerSchema.safeParse({ ...base, email: 'nope' }).success).toBe(false);
    expect(trainerSchema.safeParse({ ...base, name: 'A' }).success).toBe(false);
    expect(trainerSchema.safeParse({ ...base, photo_url: 'javascript:alert(1)' }).success).toBe(false);
  });
});

describe('D-061 member set_photo action', () => {
  const id = '00000000-0000-4000-8000-000000000000';

  it('accepts set_photo with an uploaded URL or empty string (remove)', () => {
    expect(memberActionSchema.safeParse({ action: 'set_photo', id, photo_url: 'https://cdn.example.com/a.jpg' }).success).toBe(true);
    expect(memberActionSchema.safeParse({ action: 'set_photo', id, photo_url: '' }).success).toBe(true);
    expect(memberActionSchema.safeParse({ action: 'add', email: 'new@example.com', photo_url: 'https://cdn.example.com/a.jpg' }).success).toBe(true);
  });

  it('rejects unsafe photo URLs', () => {
    expect(memberActionSchema.safeParse({ action: 'set_photo', id, photo_url: 'javascript:alert(1)' }).success).toBe(false);
    expect(memberActionSchema.safeParse({ action: 'set_photo', id, photo_url: 'data:image/png;base64,AAAA' }).success).toBe(false);
  });
});
