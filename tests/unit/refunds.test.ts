import { describe, expect, it } from 'vitest';
import {
  classifyExistingRefunds,
  expectedRefundPaise,
  isPermanentRazorpayRefundError,
  MAX_AUTO_REFUND_ATTEMPTS,
  AUTO_REFUND_LEASE_MINUTES,
} from '@/lib/refunds';

describe('D-056 automatic refund safeguard - pure helpers', () => {
  it('uses the exact captured paise stored at queue time, falling back to amount_inr', () => {
    expect(expectedRefundPaise({ amount_inr: 1499 })).toBe(149900);
    expect(expectedRefundPaise({ amount_inr: 1499, refund_amount_paise: 149800 })).toBe(149800);
    expect(expectedRefundPaise({ amount_inr: 1499, refund_amount_paise: '120050' })).toBe(120050);
    expect(expectedRefundPaise({ amount_inr: 100, refund_amount_paise: 0 })).toBe(10000);
    expect(expectedRefundPaise({ amount_inr: 0, refund_amount_paise: 0 })).toBe(0);
  });

  it('creates a refund only when no active refund exists (failed attempts are ignored)', () => {
    expect(classifyExistingRefunds([], 149900)).toMatchObject({ state: 'none', refundId: null, processedPaise: 0 });
    expect(classifyExistingRefunds([{ id: 'rfnd_fail', amount: 149900, status: 'failed' }], 149900)).toMatchObject({
      state: 'none',
      refundId: null,
    });
  });

  it('treats a full processed refund as complete and never asks for a second refund', () => {
    expect(
      classifyExistingRefunds([{ id: 'rfnd_ok', amount: 149900, status: 'processed', created_at: 2 }], 149900),
    ).toMatchObject({ state: 'processed', refundId: 'rfnd_ok', processedPaise: 149900 });
    // Over-refunded (gateway oddity) is still processed: never create another refund.
    expect(classifyExistingRefunds([{ id: 'rfnd_big', amount: 200000, status: 'processed' }], 149900).state).toBe('processed');
  });

  it('sums multiple processed refunds (e.g. dashboard partial followed by remainder)', () => {
    const refunds = [
      { id: 'rfnd_1', amount: 50000, status: 'processed', created_at: 1 },
      { id: 'rfnd_2', amount: 99900, status: 'processed', created_at: 2 },
      { id: 'rfnd_3', amount: 149900, status: 'failed', created_at: 3 },
    ];
    expect(classifyExistingRefunds(refunds, 149900)).toMatchObject({
      state: 'processed',
      refundId: 'rfnd_2',
      processedPaise: 149900,
    });
  });

  it('waits while a refund is in flight instead of creating another one', () => {
    expect(classifyExistingRefunds([{ id: 'rfnd_p', amount: 149900, status: 'pending' }], 149900)).toMatchObject({
      state: 'pending',
      refundId: 'rfnd_p',
    });
    expect(
      classifyExistingRefunds(
        [
          { id: 'rfnd_part', amount: 50000, status: 'processed', created_at: 1 },
          { id: 'rfnd_rest', amount: 99900, status: 'created', created_at: 2 },
        ],
        149900,
      ),
    ).toMatchObject({ state: 'pending', refundId: 'rfnd_rest', processedPaise: 50000, inFlightPaise: 99900 });
  });

  it('flags a processed partial refund with nothing in flight for manual review (never double refunds)', () => {
    expect(classifyExistingRefunds([{ id: 'rfnd_part', amount: 50000, status: 'processed' }], 149900)).toMatchObject({
      state: 'partial_manual',
      refundId: 'rfnd_part',
      processedPaise: 50000,
    });
  });

  it('only treats non-retryable 4xx gateway errors as permanent', () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(isPermanentRazorpayRefundError({ status })).toBe(true);
    }
    for (const status of [408, 409, 425, 429, 500, 502, 503]) {
      expect(isPermanentRazorpayRefundError({ status })).toBe(false);
    }
    expect(isPermanentRazorpayRefundError(new Error('network'))).toBe(false);
    expect(isPermanentRazorpayRefundError(null)).toBe(false);
  });

  it('has bounded retries and a lease longer than one gateway attempt', () => {
    expect(MAX_AUTO_REFUND_ATTEMPTS).toBeGreaterThan(1);
    expect(MAX_AUTO_REFUND_ATTEMPTS).toBeLessThanOrEqual(100);
    expect(AUTO_REFUND_LEASE_MINUTES).toBeGreaterThanOrEqual(1);
  });
});
