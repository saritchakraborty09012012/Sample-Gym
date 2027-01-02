import { describe, expect, it } from 'vitest';
import { digitCount, limitPhoneInsert, PHONE_LIMIT_MESSAGE, PHONE_MAX_DIGITS } from '@/components/site/InputRules';
import { checkoutSchema, enquirySchema, leadSchema } from '@/lib/validation';

describe('D-058 site-wide lowercase emails and 10-digit phone fields', () => {
  it('counts digits correctly', () => {
    expect(digitCount('9876543210')).toBe(10);
    expect(digitCount('98765 43210')).toBe(10);
    expect(digitCount('')).toBe(0);
    expect(PHONE_MAX_DIGITS).toBe(10);
    expect(PHONE_LIMIT_MESSAGE).toMatch(/more than 10 digits/i);
  });

  it('stops accepting digits after 10 without cutting off the left side', () => {
    expect(limitPhoneInsert('9876543210', '5', 10, 10)).toEqual({ allowed: '', blocked: true, droppedNonDigits: false });
    expect(limitPhoneInsert('9876543210', '987', 10, 10)).toEqual({ allowed: '', blocked: true, droppedNonDigits: false });
    // 8 digits + 5 typed -> only 2 accepted, warning shown, first 8 never shift out
    expect(limitPhoneInsert('98765432', '56789', 8, 8)).toEqual({ allowed: '56', blocked: true, droppedNonDigits: false });
    expect(limitPhoneInsert('98765432', '56', 8, 8)).toEqual({ allowed: '56', blocked: false, droppedNonDigits: false });
  });

  it('drops non-digits from phone input without a 10-digit warning', () => {
    expect(limitPhoneInsert('98765', 'a', 5, 5)).toEqual({ allowed: '', blocked: false, droppedNonDigits: true });
    expect(limitPhoneInsert('98765', '-4', 5, 5)).toEqual({ allowed: '4', blocked: false, droppedNonDigits: true });
    expect(limitPhoneInsert('9876543210', 'x', 10, 10)).toEqual({ allowed: '', blocked: false, droppedNonDigits: true });
  });

  it('normalises uppercase emails to lowercase on the server as well', () => {
    const base = {
      name: 'Test User',
      phone: '9876543210',
      email: 'USER.Name@Example.COM',
      consent: true,
      company: '',
    };
    const lead = leadSchema.safeParse({ ...base, goal: 'Strength' });
    expect(lead.success).toBe(true);
    if (lead.success) expect(lead.data.email).toBe('user.name@example.com');

    const enquiry = enquirySchema.safeParse({ ...base, message: 'Need membership details.' });
    expect(enquiry.success).toBe(true);
    if (enquiry.success) expect(enquiry.data.email).toBe('user.name@example.com');

    const checkout = checkoutSchema.safeParse({ ...base, plan_slug: 'ignite-monthly' });
    expect(checkout.success).toBe(true);
    if (checkout.success) expect(checkout.data.email).toBe('user.name@example.com');
  });
});
