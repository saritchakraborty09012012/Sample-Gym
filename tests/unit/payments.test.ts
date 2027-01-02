import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activeMembershipMessage,
  autopayPeriodForMonths,
  checkoutPurpose,
  formatMembershipDate,
  isActiveMembership,
  shouldRefundActiveMemberPayment,
  getPaymentsMode,
  hmacHex,
  isSubscriptionAlreadyStoppedError,
  mockPaymentSignature,
  razorpayKeyMode,
  subscriptionPeriodForMonths,
  subscriptionTotalCount,
  timingSafeEqual,
  verifyRazorpayPaymentSignature,
  verifyRazorpaySubscriptionSignature,
  verifyRazorpayWebhookSignature,
} from '@/lib/payments';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('hmac helpers', () => {
  it('matches the published HMAC-SHA256 test vector', () => {
    // key = "key", data = "The quick brown fox jumps over the lazy dog"
    expect(hmacHex('key', 'The quick brown fox jumps over the lazy dog')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );
  });

  it('compares equal strings and rejects different lengths/content', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('razorpay payment signature', () => {
  const secret = 'test_key_secret';
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ987';
  const signature = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

  it('accepts the correct checkout signature', () => {
    expect(verifyRazorpayPaymentSignature(orderId, paymentId, signature, secret)).toBe(true);
  });

  it('rejects tampered order id, payment id, signature or wrong secret', () => {
    expect(verifyRazorpayPaymentSignature(orderId, 'pay_OTHER', signature, secret)).toBe(false);
    expect(verifyRazorpayPaymentSignature('order_OTHER', paymentId, signature, secret)).toBe(false);
    expect(verifyRazorpayPaymentSignature(orderId, paymentId, signature.replace(/^./, '0'), secret)).toBe(false);
    expect(verifyRazorpayPaymentSignature(orderId, paymentId, signature, 'wrong_secret')).toBe(false);
  });

  it('accepts empty-ish signature without throwing', () => {
    expect(verifyRazorpayPaymentSignature(orderId, paymentId, '', secret)).toBe(false);
  });
});

describe('razorpay webhook signature', () => {
  const secret = 'whsec_test';
  const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1' } } } });
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');

  it('verifies the raw body signature', () => {
    expect(verifyRazorpayWebhookSignature(raw, sig, secret)).toBe(true);
  });

  it('rejects a body modified by whitespace', () => {
    expect(verifyRazorpayWebhookSignature(raw.replace('{', '{ '), sig, secret)).toBe(false);
    expect(verifyRazorpayWebhookSignature(raw, sig, `${secret}x`)).toBe(false);
  });
});

describe('razorpay subscription signature (D-045)', () => {
  const secret = 'test_key_secret';
  const subscriptionId = 'sub_ABC123';
  const paymentId = 'pay_XYZ987';
  // Razorpay signs subscription checkouts as HMAC(payment_id + "|" + subscription_id).
  const signature = crypto.createHmac('sha256', secret).update(`${paymentId}|${subscriptionId}`).digest('hex');

  it('accepts the correct subscription checkout signature', () => {
    expect(verifyRazorpaySubscriptionSignature(paymentId, subscriptionId, signature, secret)).toBe(true);
  });

  it('is not confused with the one-time order signature order', () => {
    const orderStyle = crypto.createHmac('sha256', secret).update(`${subscriptionId}|${paymentId}`).digest('hex');
    expect(verifyRazorpaySubscriptionSignature(paymentId, subscriptionId, orderStyle, secret)).toBe(false);
    expect(verifyRazorpayPaymentSignature(subscriptionId, paymentId, orderStyle, secret)).toBe(true);
  });

  it('rejects tampered ids, signature or wrong secret', () => {
    expect(verifyRazorpaySubscriptionSignature('pay_OTHER', subscriptionId, signature, secret)).toBe(false);
    expect(verifyRazorpaySubscriptionSignature(paymentId, 'sub_OTHER', signature, secret)).toBe(false);
    expect(verifyRazorpaySubscriptionSignature(paymentId, subscriptionId, signature, 'wrong')).toBe(false);
    expect(verifyRazorpaySubscriptionSignature(paymentId, subscriptionId, '', secret)).toBe(false);
  });
});

describe('subscription billing period and total count', () => {
  it('maps 1 / 3 / 12 month plans to Razorpay periods', () => {
    expect(subscriptionPeriodForMonths(1)).toEqual({ period: 'monthly', interval: 1 });
    expect(subscriptionPeriodForMonths(3)).toEqual({ period: 'monthly', interval: 3 });
    expect(subscriptionPeriodForMonths(12)).toEqual({ period: 'yearly', interval: 1 });
    expect(subscriptionPeriodForMonths(24)).toEqual({ period: 'yearly', interval: 2 });
  });

  it('never returns a zero/negative interval for odd input', () => {
    expect(subscriptionPeriodForMonths(0)).toEqual({ period: 'monthly', interval: 1 });
    expect(subscriptionPeriodForMonths(-5)).toEqual({ period: 'monthly', interval: 1 });
    expect(subscriptionPeriodForMonths(18)).toEqual({ period: 'monthly', interval: 12 });
  });

  it('keeps mandates within Razorpay total_count limits', () => {
    expect(subscriptionTotalCount(1)).toBe(60);
    expect(subscriptionTotalCount(3)).toBe(20);
    expect(subscriptionTotalCount(12)).toBe(10);
    for (const m of [1, 2, 3, 6, 12, 24, 0, 999]) {
      const n = subscriptionTotalCount(m);
      expect(n).toBeGreaterThanOrEqual(6);
      expect(n).toBeLessThanOrEqual(60);
    }
  });
});

describe('autopayPeriodForMonths (D-045 exact billing cadence)', () => {
  it('maps representable durations exactly', () => {
    expect(autopayPeriodForMonths(1)).toEqual({ period: 'monthly', interval: 1 });
    expect(autopayPeriodForMonths(3)).toEqual({ period: 'monthly', interval: 3 });
    expect(autopayPeriodForMonths(11)).toEqual({ period: 'monthly', interval: 11 });
    expect(autopayPeriodForMonths(12)).toEqual({ period: 'yearly', interval: 1 });
    expect(autopayPeriodForMonths(24)).toEqual({ period: 'yearly', interval: 2 });
  });

  it('refuses durations Razorpay cannot bill exactly (no silent wrong-term mandate)', () => {
    expect(autopayPeriodForMonths(18)).toBeNull();
    expect(autopayPeriodForMonths(13)).toBeNull();
    expect(autopayPeriodForMonths(0)).toBeNull();
    expect(autopayPeriodForMonths(-3)).toBeNull();
    expect(autopayPeriodForMonths(Number.NaN)).toBeNull();
    expect(autopayPeriodForMonths(132)).toBeNull();
  });
});

describe('isSubscriptionAlreadyStoppedError', () => {
  it('accepts only already-stopped / never-billed responses', () => {
    expect(isSubscriptionAlreadyStoppedError({ status: 404 })).toBe(true);
    expect(isSubscriptionAlreadyStoppedError(new Error('Subscription cannot be cancelled since no billing cycle is going on'))).toBe(true);
    expect(isSubscriptionAlreadyStoppedError(new Error('Subscription is already cancelled'))).toBe(true);
    expect(isSubscriptionAlreadyStoppedError(new Error('Subscription has been completed'))).toBe(true);
    expect(isSubscriptionAlreadyStoppedError(new Error('Subscription does not exist'))).toBe(true);
  });

  it('does not swallow unrelated validation / server / rate-limit errors', () => {
    expect(isSubscriptionAlreadyStoppedError({ status: 500 })).toBe(false);
    expect(isSubscriptionAlreadyStoppedError({ status: 429 })).toBe(false);
    expect(isSubscriptionAlreadyStoppedError({ status: 400 })).toBe(false);
    expect(isSubscriptionAlreadyStoppedError(new Error('Subscription cannot be cancelled for this account'))).toBe(false);
    expect(isSubscriptionAlreadyStoppedError(new Error('amount must be at least 100'))).toBe(false);
  });
});

describe('checkoutPurpose', () => {
  it('is new without an active membership, renewal on the same plan, switch on another plan', () => {
    expect(checkoutPurpose(false, false)).toBe('new');
    expect(checkoutPurpose(false, true)).toBe('new');
    expect(checkoutPurpose(true, true)).toBe('renewal');
    expect(checkoutPurpose(true, false)).toBe('switch');
  });
});

describe('D-066 active-member guard helpers', () => {
  const today = '2027-01-02';

  it('treats active/expiring memberships as active until the expiry date (inclusive)', () => {
    expect(isActiveMembership({ status: 'active', expiry_date: '2027-01-02' }, today)).toBe(true);
    expect(isActiveMembership({ status: 'expiring', expiry_date: '2027-01-02' }, today)).toBe(true);
    expect(isActiveMembership({ status: 'active', expiry_date: '2027-03-01' }, today)).toBe(true);
    // Active row with no expiry date is treated as active so a second payment is never accepted.
    expect(isActiveMembership({ status: 'active', expiry_date: null }, today)).toBe(true);
  });

  it('allows a new purchase once the membership has expired', () => {
    expect(isActiveMembership({ status: 'active', expiry_date: '2027-01-01' }, today)).toBe(false);
    expect(isActiveMembership({ status: 'expiring', expiry_date: '2026-12-31' }, today)).toBe(false);
    expect(isActiveMembership({ status: 'expired', expiry_date: '2027-06-01' }, today)).toBe(false);
    expect(isActiveMembership({ status: 'cancelled', expiry_date: null }, today)).toBe(false);
    expect(isActiveMembership({ status: 'refunded', expiry_date: '2027-06-01' }, today)).toBe(false);
    expect(isActiveMembership({ status: 'pending_payment', expiry_date: null }, today)).toBe(false);
    expect(isActiveMembership(null, today)).toBe(false);
  });

  it('formats the refusal message with the expiry date', () => {
    expect(formatMembershipDate('2027-03-01')).toBe('1 Mar 2027');
    expect(formatMembershipDate(null)).toBe('');
    const msg = activeMembershipMessage('2027-03-01');
    expect(msg).toContain('already has an active membership');
    expect(msg).toContain('valid until 1 Mar 2027');
    expect(msg).toContain('once it expires');
    expect(activeMembershipMessage(null)).not.toContain('valid until');
  });

  it('refuses a one-time capture while the member is still covered, but allows expired or pending', () => {
    // Pending first purchase: normal activation.
    expect(
      shouldRefundActiveMemberPayment({
        targetStatus: 'pending_payment',
        targetExpiry: null,
        anotherActiveMembership: false,
        todayIso: today,
      }),
    ).toBe(false);
    // Expired membership: renewal / switch is allowed after expiry.
    expect(
      shouldRefundActiveMemberPayment({
        targetStatus: 'expired',
        targetExpiry: '2026-12-20',
        anotherActiveMembership: false,
        todayIso: today,
      }),
    ).toBe(false);
    // Same membership row still active: refuse (e.g. an old renewal checkout paid again).
    expect(
      shouldRefundActiveMemberPayment({
        targetStatus: 'active',
        targetExpiry: '2027-02-01',
        anotherActiveMembership: false,
        todayIso: today,
      }),
    ).toBe(true);
    // Pending row for a guest whose email already has a different active membership: refuse.
    expect(
      shouldRefundActiveMemberPayment({
        targetStatus: 'pending_payment',
        targetExpiry: null,
        anotherActiveMembership: true,
        todayIso: today,
      }),
    ).toBe(true);
  });
});

describe('razorpayKeyMode', () => {
  it('reads test vs live from the key id prefix', () => {
    vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_abc');
    expect(razorpayKeyMode()).toBe('test');
    vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_live_abc');
    expect(razorpayKeyMode()).toBe('live');
    vi.stubEnv('RAZORPAY_KEY_ID', '');
    expect(razorpayKeyMode()).toBe('live');
  });
});

describe('mock signature', () => {
  it('is deterministic per order/payment and secret', () => {
    const a = mockPaymentSignature('mock_order_1', 'mock_pay_1', 's3cret');
    const b = mockPaymentSignature('mock_order_1', 'mock_pay_1', 's3cret');
    const c = mockPaymentSignature('mock_order_2', 'mock_pay_1', 's3cret');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('getPaymentsMode', () => {
  it('defaults to disabled with no env', () => {
    vi.stubEnv('PAYMENTS_MODE', '');
    vi.stubEnv('ALLOW_MOCK_PAYMENTS', '');
    vi.stubEnv('MOCK_PAYMENT_SECRET', '');
    expect(getPaymentsMode()).toBe('disabled');
  });

  it('never enables mock in production even with flags', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PAYMENTS_MODE', 'mock');
    vi.stubEnv('ALLOW_MOCK_PAYMENTS', 'true');
    vi.stubEnv('MOCK_PAYMENT_SECRET', 'secret');
    expect(getPaymentsMode()).toBe('disabled');
  });

  it('enables mock only with flag + secret outside production', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('PAYMENTS_MODE', 'mock');
    vi.stubEnv('ALLOW_MOCK_PAYMENTS', 'false');
    vi.stubEnv('MOCK_PAYMENT_SECRET', 'secret');
    expect(getPaymentsMode()).toBe('disabled');

    vi.stubEnv('ALLOW_MOCK_PAYMENTS', 'true');
    vi.stubEnv('MOCK_PAYMENT_SECRET', '');
    expect(getPaymentsMode()).toBe('disabled');

    vi.stubEnv('MOCK_PAYMENT_SECRET', 'secret');
    expect(getPaymentsMode()).toBe('mock');
  });

  it('enables razorpay only when all three keys are present', () => {
    vi.stubEnv('PAYMENTS_MODE', 'razorpay');
    vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'secret');
    vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', '');
    expect(getPaymentsMode()).toBe('disabled');

    vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', 'whsec');
    expect(getPaymentsMode()).toBe('razorpay');
  });
});
