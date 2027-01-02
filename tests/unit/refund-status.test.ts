import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  queue: [] as Record<string, unknown>[][],
  attempt: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  getSql: () => async () => mock.queue.shift() ?? [],
}));

vi.mock('@/lib/refunds', () => ({
  attemptAutoRefund: mock.attempt,
}));

import { GET } from '@/app/api/payments/status/route';

function req(orderId: string, ip: string) {
  return new Request(`http://localhost/api/payments/status?order_id=${encodeURIComponent(orderId)}`, {
    headers: { 'x-forwarded-for': ip },
  });
}

function row(over: Record<string, unknown> = {}) {
  return {
    id: 'pay_row_1',
    payment_status: 'refund_pending',
    amount_inr: 1499,
    purpose: 'new',
    is_subscription: false,
    membership_status: 'pending_payment',
    plan_name: 'Ignite',
    duration_months: 1,
    method: 'upi',
    razorpay_payment_id: 'pay_AUTO1',
    refund_reason: 'membership_closed',
    refund_needs_manual: false,
    ...over,
  };
}

describe('GET /api/payments/status - D-056 auto refund retry', () => {
  beforeEach(() => {
    mock.queue = [];
    mock.attempt.mockReset();
  });

  it('retries a queued automatic refund and returns the refreshed public status only', async () => {
    mock.attempt.mockResolvedValue({ status: 'refunded', paymentRowId: 'pay_row_1', refundId: 'rfnd_1' });
    mock.queue = [
      [row()],
      [row({ payment_status: 'refunded', membership_status: 'cancelled' })],
    ];
    const res = await GET(req('order_AUTO_1', '198.51.100.1'));
    expect(res.status).toBe(200);
    expect(mock.attempt).toHaveBeenCalledTimes(1);
    expect(mock.attempt).toHaveBeenCalledWith('pay_row_1');
    const body = await res.json();
    expect(body.payment_status).toBe('refunded');
    expect(body.payment_method).toBeNull();
    expect(body.payment_reference).toBeNull();
    expect(Object.keys(body).sort()).toEqual([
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
    expect(JSON.stringify(body)).not.toContain('refund_reason');
  });

  it('does not retry when the row needs manual review or the attempt is skipped', async () => {
    mock.queue = [[row({ refund_needs_manual: true })]];
    let res = await GET(req('order_AUTO_2', '198.51.100.2'));
    expect(mock.attempt).not.toHaveBeenCalled();
    expect((await res.json()).payment_status).toBe('refund_pending');

    mock.queue = [[row()]];
    mock.attempt.mockResolvedValue({ status: 'skipped', paymentRowId: 'pay_row_1' });
    res = await GET(req('order_AUTO_3', '198.51.100.3'));
    expect(mock.attempt).toHaveBeenCalledTimes(1);
    expect((await res.json()).payment_status).toBe('refund_pending');
  });

  it('never attempts a refund for a normal captured or manual refund row, and survives a worker error', async () => {
    mock.queue = [[row({ payment_status: 'captured', refund_reason: null, membership_status: 'active' })]];
    let res = await GET(req('order_AUTO_4', '198.51.100.4'));
    expect(mock.attempt).not.toHaveBeenCalled();
    expect((await res.json()).payment_status).toBe('captured');

    mock.queue = [[row()]];
    mock.attempt.mockRejectedValue(new Error('worker exploded'));
    res = await GET(req('order_AUTO_5', '198.51.100.5'));
    expect(res.status).toBe(200);
    expect((await res.json()).payment_status).toBe('refund_pending');
  });
});
