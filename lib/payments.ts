import crypto from 'node:crypto';

export type PaymentsMode = 'disabled' | 'razorpay' | 'mock';

export function getPaymentsMode(): PaymentsMode {
  const raw = (process.env.PAYMENTS_MODE || 'disabled').toLowerCase();
  const isProd = process.env.NODE_ENV === 'production';
  const mockAllowed = process.env.ALLOW_MOCK_PAYMENTS === 'true' && !isProd && Boolean(process.env.MOCK_PAYMENT_SECRET);
  const razorpayReady = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET);
  if (raw === 'mock' && mockAllowed) return 'mock';
  if (raw === 'razorpay' && razorpayReady) return 'razorpay';
  return 'disabled';
}

export function hmacHex(secret: string, data: string) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

export function timingSafeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/** Razorpay checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyRazorpayPaymentSignature(orderId: string, paymentId: string, signature: string, keySecret: string) {
  return timingSafeEqual(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/** Razorpay webhook signature: HMAC_SHA256(rawBody, webhook_secret). */
export function verifyRazorpayWebhookSignature(rawBody: string, signature: string, webhookSecret: string) {
  return timingSafeEqual(hmacHex(webhookSecret, rawBody), signature);
}

export function mockPaymentSignature(mockOrderId: string, mockPaymentId: string, secret: string) {
  return hmacHex(secret, `mock|${mockOrderId}|${mockPaymentId}`);
}

export async function createRazorpayOrder(input: { amountInr: number; receipt: string; notes?: Record<string, string> }) {
  const keyId = process.env.RAZORPAY_KEY_ID!;
  const keySecret = process.env.RAZORPAY_KEY_SECRET!;
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: input.amountInr * 100,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes || {},
    }),
  });
  const data = (await res.json()) as { id?: string; error?: { description?: string } };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.description || 'Could not create Razorpay order');
  }
  return data.id;
}

/** Cancel a Razorpay subscription at cycle end (or immediately when atCycleEnd=false). */
export async function cancelRazorpaySubscription(subscriptionId: string, atCycleEnd = true) {
  const keyId = process.env.RAZORPAY_KEY_ID!;
  const keySecret = process.env.RAZORPAY_KEY_SECRET!;
  const res = await fetch(`https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ cancel_at_cycle_end: atCycleEnd ? 1 : 0 }),
  });
  const data = (await res.json()) as { id?: string; error?: { description?: string } };
  if (!res.ok || !data.id) throw new Error(data.error?.description || 'Could not cancel the subscription');
  return data.id;
}

export async function razorpayRefund(paymentId: string, amountInr: number, notes?: Record<string, string>) {
  const keyId = process.env.RAZORPAY_KEY_ID!;
  const keySecret = process.env.RAZORPAY_KEY_SECRET!;
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: amountInr * 100, notes: notes || {} }),
  });
  const data = (await res.json()) as { id?: string; error?: { description?: string } };
  if (!res.ok || !data.id) throw new Error(data.error?.description || 'Refund request failed');
  return data.id;
}
