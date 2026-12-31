import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMock = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));

vi.mock('@/lib/db', () => ({
  getSql: () => async () => dbMock.rows,
}));

import { GET } from '@/app/api/payments/status/route';

function req(orderId: string, ip = '203.0.113.5') {
  return new Request(`http://localhost/api/payments/status?order_id=${encodeURIComponent(orderId)}`, {
    headers: { 'x-forwarded-for': ip },
  });
}

function row(over: Record<string, unknown>) {
  return {
    payment_status: 'captured',
    amount_inr: 1499,
    purpose: 'membership',
    is_subscription: false,
    membership_status: 'active',
    plan_name: 'Ignite',
    duration_months: 1,
    method: 'upi',
    razorpay_payment_id: 'pay_TEST123456',
    ...over,
  };
}

describe('GET /api/payments/status - verified method only', () => {
  beforeEach(() => {
    dbMock.rows = [];
  });

  it('rejects missing/invalid order references', async () => {
    const bare = await new Request('http://localhost/api/payments/status');
    expect((await GET(bare)).status).toBe(400);
    const bad = await GET(req("x'; drop table payments;--", '203.0.113.6'));
    expect(bad.status).toBe(400);
  });

  it('returns 404 when no payment row exists', async () => {
    const res = await GET(req('order_NOTFOUND1', '203.0.113.7'));
    expect(res.status).toBe(404);
  });

  it('exposes method and payment reference only for captured payments', async () => {
    dbMock.rows = [row({})];
    const res = await GET(req('order_TEST1234', '203.0.113.8'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.payment_status).toBe('captured');
    expect(body.payment_method).toBe('upi');
    expect(body.payment_reference).toBe('pay_TEST123456');
    const keys = Object.keys(body).sort();
    expect(keys).toEqual([
      'amount_inr',
      'autopay',
      'duration_months',
      'membership_status',
      'ok',
      'order_id',
      'payment_method',
      'payment_reference',
      'payment_status',
      'plan_name',
      'purpose',
    ]);
    expect(JSON.stringify(body)).not.toMatch(/"(phone|email|full_name|customer_name|razorpay_payment_id)"/);
  });

  it('normalises card and other method names', async () => {
    dbMock.rows = [row({ method: ' Card ', razorpay_payment_id: 'pay_CARD0001' })];
    const res = await GET(req('order_CARD1234', '203.0.113.9'));
    const body = await res.json();
    expect(body.payment_method).toBe('card');
    expect(body.payment_reference).toBe('pay_CARD0001');
  });

  it('never exposes method or payment reference for pending/failed/captured-less rows', async () => {
    for (const status of ['created', 'pending', 'failed', 'cancelled', 'refund_pending', 'refunded']) {
      dbMock.rows = [row({ payment_status: status, membership_status: 'pending_payment', razorpay_payment_id: 'pay_SECRETREF' })];
      const res = await GET(req(`order_${status.toUpperCase()}`, '203.0.113.10'));
      const body = await res.json();
      expect(body.payment_status).toBe(status);
      expect(body.payment_method).toBeNull();
      expect(body.payment_reference).toBeNull();
      expect(JSON.stringify(body)).not.toContain('pay_SECRETREF');
    }
  });

  it('rejects unsafe or missing stored method strings for captured rows', async () => {
    dbMock.rows = [row({ method: '<script>alert(1)</script>' })];
    let body = await (await GET(req('order_UNSAFE01', '203.0.113.11'))).json();
    expect(body.payment_status).toBe('captured');
    expect(body.payment_method).toBeNull();
    expect(body.payment_reference).toBe('pay_TEST123456');

    dbMock.rows = [row({ method: null })];
    body = await (await GET(req('order_NOMETHOD', '203.0.113.12'))).json();
    expect(body.payment_method).toBeNull();
  });

  it('falls back to the order reference when payment id is missing on a captured row', async () => {
    dbMock.rows = [row({ razorpay_payment_id: null, method: 'upi' })];
    const body = await (await GET(req('order_FALLBACK1', '203.0.113.13'))).json();
    expect(body.payment_reference).toBe('order_FALLBACK1');
    expect(body.payment_method).toBe('upi');
  });
});
