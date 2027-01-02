import { describe, expect, it } from 'vitest';
import { CHECKOUT_SIGNUP_KEY, parseCheckoutHandoff, signupHrefForHandoff, signupPrefillFromSearch } from '@/lib/checkout-signup';

describe('parseCheckoutHandoff', () => {
  it('parses a hand-off only for the matching order id and a valid email', () => {
    const raw = JSON.stringify({ order_id: 'order_123', email: 'Buyer@Example.com ', name: 'Riya Das', phone: '9876543210' });
    const h = parseCheckoutHandoff(raw, 'order_123');
    expect(h).toEqual({ order_id: 'order_123', email: 'buyer@example.com', name: 'Riya Das', phone: '9876543210' });
  });

  it('rejects a wrong order id, invalid email, bad json or missing raw', () => {
    expect(parseCheckoutHandoff(null, 'order_123')).toBeNull();
    expect(parseCheckoutHandoff(JSON.stringify({ order_id: 'other', email: 'a@b.com' }), 'order_123')).toBeNull();
    expect(parseCheckoutHandoff(JSON.stringify({ order_id: 'order_123', email: 'not-an-email' }), 'order_123')).toBeNull();
    expect(parseCheckoutHandoff('{oops', 'order_123')).toBeNull();
  });
});

describe('signupHrefForHandoff', () => {
  it('builds the pre-filled signup URL', () => {
    const h = { order_id: 'order_123', email: 'buyer@example.com', name: 'Riya Das', phone: '9876543210' };
    expect(signupHrefForHandoff(h)).toBe('/account/signup?email=buyer%40example.com&name=Riya+Das&phone=9876543210');
  });

  it('omits missing details', () => {
    expect(signupHrefForHandoff({ email: 'a@b.com', name: '', phone: '' })).toBe('/account/signup?email=a%40b.com');
  });
});

describe('signupPrefillFromSearch', () => {
  it('reads email, name and phone from the query string', () => {
    expect(signupPrefillFromSearch('?email=Buyer@Example.com&name=Riya&phone=9876543210')).toEqual({
      email: 'buyer@example.com',
      name: 'Riya',
      phone: '9876543210',
    });
  });

  it('ignores invalid values', () => {
    expect(signupPrefillFromSearch('?email=nope&phone=123')).toEqual({ email: '', name: '', phone: '' });
  });
});

describe('CHECKOUT_SIGNUP_KEY', () => {
  it('is the sessionStorage key used by the checkout client', () => {
    expect(CHECKOUT_SIGNUP_KEY).toBe('t3_checkout_signup');
  });
});
