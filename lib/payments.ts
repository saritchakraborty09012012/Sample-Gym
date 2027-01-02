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

/** 'test' when the configured key id starts with rzp_test_, otherwise 'live' (used to pick the right subscription plan ids). */
export function razorpayKeyMode(): 'test' | 'live' {
  return (process.env.RAZORPAY_KEY_ID || '').startsWith('rzp_test_') ? 'test' : 'live';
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

export type CheckoutPurpose = 'new' | 'renewal' | 'switch';

/**
 * What a checkout means for a signed-in member: no active membership -> 'new' (a fresh membership row),
 * the same plan -> 'renewal' (extends the existing expiry), a different plan -> 'switch' (new plan starts today).
 */
export function checkoutPurpose(hasActiveMembership: boolean, samePlan: boolean): CheckoutPurpose {
  if (!hasActiveMembership) return 'new';
  return samePlan ? 'renewal' : 'switch';
}

/**
 * D-066: an existing member whose membership still has time left cannot pay again.
 * A membership is "active" when its status is active/expiring and its expiry date is today or later
 * (IST calendar date, like every other membership date - D-045). An active row without an expiry date
 * is treated as active, so a second payment is never accepted on incomplete data.
 */
export function isActiveMembership(
  m: { status?: string | null; expiry_date?: string | null } | null | undefined,
  todayIso: string,
): boolean {
  if (!m) return false;
  const status = (m.status || '').toLowerCase();
  if (status !== 'active' && status !== 'expiring') return false;
  if (!m.expiry_date) return true;
  return m.expiry_date.slice(0, 10) >= todayIso;
}

/** Friendly English date for membership messages (e.g. "1 Mar 2027"); the calendar date is kept as-is. */
export function formatMembershipDate(dateIso: string | null | undefined): string {
  if (!dateIso) return '';
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1]} ${y}`;
}

/** D-066: the message shown when checkout is refused because the email already has an active membership. */
export function activeMembershipMessage(expiryDate: string | null | undefined): string {
  const until = formatMembershipDate(expiryDate);
  const when = until ? ` Your current membership is valid until ${until}.` : '';
  return `This email already has an active membership, so a second payment is not accepted.${when} You can buy a new plan once it expires. For any change before then, please contact the gym desk.`;
}

/**
 * D-066: should a one-time captured order payment be refused and auto-refunded because the member
 * is still covered? True when the payment's own membership is still active OR another active
 * membership exists for the same email / account. Autopay cycle charges never use this rule -
 * they legitimately stack the next term on top of the current one.
 */
export function shouldRefundActiveMemberPayment(args: {
  targetStatus: string | null | undefined;
  targetExpiry: string | null | undefined;
  anotherActiveMembership: boolean;
  todayIso: string;
}): boolean {
  if (args.anotherActiveMembership) return true;
  return isActiveMembership({ status: args.targetStatus, expiry_date: args.targetExpiry }, args.todayIso);
}

/** Razorpay checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyRazorpayPaymentSignature(orderId: string, paymentId: string, signature: string, keySecret: string) {
  return timingSafeEqual(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/** Razorpay subscription checkout signature: HMAC_SHA256(payment_id + "|" + subscription_id, key_secret). */
export function verifyRazorpaySubscriptionSignature(paymentId: string, subscriptionId: string, signature: string, keySecret: string) {
  return timingSafeEqual(hmacHex(keySecret, `${paymentId}|${subscriptionId}`), signature);
}

/** Razorpay webhook signature: HMAC_SHA256(rawBody, webhook_secret). */
export function verifyRazorpayWebhookSignature(rawBody: string, signature: string, webhookSecret: string) {
  return timingSafeEqual(hmacHex(webhookSecret, rawBody), signature);
}

export function mockPaymentSignature(mockOrderId: string, mockPaymentId: string, secret: string) {
  return hmacHex(secret, `mock|${mockOrderId}|${mockPaymentId}`);
}

/**
 * Razorpay billing period for a membership that runs `months` months:
 * 1 -> monthly, 3 -> every 3 months, 12 -> yearly. Anything else falls back to monthly (capped at 12).
 */
export function subscriptionPeriodForMonths(months: number): { period: 'monthly' | 'yearly'; interval: number } {
  const m = Math.max(1, Math.round(months || 1));
  if (m % 12 === 0) return { period: 'yearly', interval: m / 12 };
  return { period: 'monthly', interval: Math.min(12, m) };
}

/**
 * D-045 autopay safety: a Razorpay plan bills on exactly one calendar cadence, and every settled charge
 * credits exactly `duration_months` of membership. Only durations that Razorpay can bill exactly are
 * allowed for autopay (1-11 months -> monthly x N; multiples of 12 up to 120 months -> yearly x N).
 * Anything else (e.g. 18 months) returns null and autopay stays off for that plan.
 */
export function autopayPeriodForMonths(months: number): { period: 'monthly' | 'yearly'; interval: number } | null {
  if (!Number.isFinite(months)) return null;
  const m = Math.round(months);
  if (m <= 0) return null;
  if (m % 12 === 0) return m / 12 <= 10 ? { period: 'yearly', interval: m / 12 } : null;
  if (m >= 1 && m <= 11) return { period: 'monthly', interval: m };
  return null;
}

/**
 * True only when Razorpay says the subscription is already stopped (cancelled/completed/halted/not found).
 * Razorpay also answers 400 "no billing cycle is going on" when cancelling a mandate that was never
 * authorised (status `created`); such a mandate has no active autopay, so it is safe to treat as stopped.
 * Anything else (validation errors, 5xx, rate limits) must NOT be swallowed.
 */
export function isSubscriptionAlreadyStoppedError(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  const msg = (err instanceof Error ? err.message : '').toLowerCase();
  if (status === 404) return true;
  if (/no billing cycle|(already|has been) (been )?(cancelled|canceled|completed|halted)|does not exist|not found/.test(msg)) return true;
  return false;
}

/** How many billing cycles a mandate runs for before Razorpay stops it (5 years for monthly plans, 10 yearly charges). */
export function subscriptionTotalCount(months: number): number {
  const m = Math.max(1, Math.round(months || 1));
  if (m % 12 === 0) return 10;
  return Math.max(6, Math.min(60, Math.round(60 / m)));
}

type RazorpayError = { error?: { description?: string; code?: string } };

/** Server-side Razorpay REST call using the configured key pair (never call this from the browser). */
export async function razorpayRequest<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error('Razorpay keys are not configured');
  const res = await fetch(`https://api.razorpay.com${path}`, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    // A hung gateway call must not hold a payment request or a refund worker forever.
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as T & RazorpayError;
  if (!res.ok) {
    const err = new Error(data.error?.description || `Razorpay request failed (${res.status})`) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = data.error?.code;
    throw err;
  }
  return data;
}

export async function createRazorpayOrder(input: { amountInr: number; receipt: string; notes?: Record<string, string> }) {
  const data = await razorpayRequest<{ id?: string }>('POST', '/v1/orders', {
    amount: Math.round(input.amountInr * 100),
    currency: 'INR',
    receipt: input.receipt,
    // Auto-capture: a membership is only ever activated for a captured payment (never for an authorization).
    payment_capture: 1,
    notes: input.notes || {},
  });
  if (!data.id) throw new Error('Could not create Razorpay order');
  return data.id;
}

export type RazorpayPayment = {
  id: string;
  order_id?: string | null;
  subscription_id?: string | null;
  amount: number;
  currency: string;
  status: string;
  method?: string | null;
  error_description?: string | null;
};

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPayment> {
  return razorpayRequest<RazorpayPayment>('GET', `/v1/payments/${encodeURIComponent(paymentId)}`);
}

export type RazorpaySubscription = {
  id: string;
  plan_id?: string;
  status?: string;
  customer_id?: string;
  current_start?: number | null;
  current_end?: number | null;
  charge_at?: number | null;
  paid_count?: number;
  remaining_count?: number;
};

export async function fetchRazorpaySubscription(subscriptionId: string): Promise<RazorpaySubscription> {
  return razorpayRequest<RazorpaySubscription>('GET', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

/** Create (or reuse) a Razorpay subscription plan for a membership plan. Used by scripts/razorpay-setup.mjs. */
export async function createRazorpayPlan(input: { name: string; description?: string; amountInr: number; period: string; interval: number }) {
  return razorpayRequest<{ id: string }>('POST', '/v1/plans', {
    period: input.period,
    interval: input.interval,
    item: {
      name: input.name,
      amount: Math.round(input.amountInr * 100),
      currency: 'INR',
      description: input.description || input.name,
    },
    notes: { gym: 'club-t3-sec4' },
  });
}

/** Create a Razorpay subscription (autopay mandate) for one member checkout. */
export async function createRazorpaySubscription(input: {
  planId: string;
  totalCount: number;
  notes?: Record<string, string>;
  customerNotify?: boolean;
}) {
  const data = await razorpayRequest<{ id?: string; status?: string }>('POST', '/v1/subscriptions', {
    plan_id: input.planId,
    total_count: input.totalCount,
    quantity: 1,
    customer_notify: input.customerNotify === false ? 0 : 1,
    notes: input.notes || {},
  });
  if (!data.id) throw new Error('Could not create Razorpay subscription');
  return { ...data, id: data.id };
}

/** Cancel a Razorpay subscription at cycle end (or immediately when atCycleEnd=false). */
export async function cancelRazorpaySubscription(subscriptionId: string, atCycleEnd = true) {
  const data = await razorpayRequest<{ id?: string }>('POST', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    cancel_at_cycle_end: atCycleEnd ? 1 : 0,
  });
  if (!data.id) throw new Error('Could not cancel the subscription');
  return data.id;
}

export type RazorpayRefund = {
  id: string;
  payment_id?: string;
  amount: number;
  currency?: string;
  status?: string | null;
  created_at?: number | null;
};

/** Refund in paise (used by the automatic stuck-payment safeguard where the captured amount is exact). */
export async function razorpayRefundPaise(paymentId: string, amountPaise: number, notes?: Record<string, string>) {
  const data = await razorpayRequest<{ id?: string; status?: string | null; amount?: number }>(
    'POST',
    `/v1/payments/${encodeURIComponent(paymentId)}/refund`,
    {
      amount: Math.max(1, Math.round(amountPaise)),
      notes: notes || {},
    },
  );
  if (!data.id) throw new Error('Refund request failed');
  return { id: data.id, status: data.status ?? null, amount: typeof data.amount === 'number' ? data.amount : Math.round(amountPaise) };
}

export async function razorpayRefund(paymentId: string, amountInr: number, notes?: Record<string, string>) {
  const res = await razorpayRefundPaise(paymentId, Math.round(amountInr * 100), notes);
  return res.id;
}

/** List every refund on a Razorpay payment (used before retrying an automatic refund so one payment is never refunded twice). */
export async function fetchRazorpayPaymentRefunds(paymentId: string): Promise<RazorpayRefund[]> {
  const data = await razorpayRequest<{ items?: RazorpayRefund[] }>(
    'GET',
    `/v1/payments/${encodeURIComponent(paymentId)}/refunds?count=100`,
  );
  return Array.isArray(data.items) ? data.items : [];
}

/** Fetch one refund by id (used to reconcile a stored refund id that is missing from the payment's refund list). */
export async function fetchRazorpayRefund(refundId: string): Promise<RazorpayRefund> {
  return razorpayRequest<RazorpayRefund>('GET', `/v1/refunds/${encodeURIComponent(refundId)}`);
}
