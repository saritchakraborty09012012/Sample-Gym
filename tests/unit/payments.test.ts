import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getPaymentsMode,
  hmacHex,
  mockPaymentSignature,
  timingSafeEqual,
  verifyRazorpayPaymentSignature,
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
