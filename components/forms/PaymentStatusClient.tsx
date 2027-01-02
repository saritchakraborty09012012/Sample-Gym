'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, CheckCircle2, Clock, Loader2, MessageCircle, Phone, ShieldCheck, XCircle } from 'lucide-react';
import { SITE, formatINR } from '@/lib/site';
import { CHECKOUT_SIGNUP_KEY, parseCheckoutHandoff, signupHrefForHandoff, type CheckoutSignupHandoff } from '@/lib/checkout-signup';

type StatusData = {
  ok?: boolean;
  error?: string;
  payment_status?: string;
  amount_inr?: number;
  autopay?: boolean;
  membership_status?: string | null;
  plan_name?: string | null;
  duration_months?: number | null;
  payment_method?: string | null;
  payment_reference?: string | null;
};

/** Phone-style UPI receipt shown only after the server confirms a captured UPI payment. Never names any UPI app. */
function UpiReceipt({ data, orderId }: { data: StatusData; orderId: string }) {
  const reference = data.payment_reference || orderId;
  const showOrderRow = Boolean(orderId && orderId !== reference);
  return (
    <div className="t3-upi-phone" data-testid="upi-receipt" role="group" aria-label="UPI payment receipt">
      <div className="t3-upi-notch" aria-hidden="true" />
      <div className="t3-upi-screen">
        <span className="t3-upi-check" aria-hidden="true">
          <CheckCircle2 size={30} />
        </span>
        <p className="t3-upi-title">Payment successful</p>
        <p className="t3-upi-amount">{typeof data.amount_inr === 'number' ? formatINR(data.amount_inr) : '—'}</p>
        <p className="t3-upi-to">
          Paid to <strong>Club T3 GYM</strong>
          <span className="mt-0.5 block text-[0.68rem] text-muted">Sector 4 Branch · Bokaro Steel City</span>
        </p>
        <dl className="t3-upi-rows">
          <div className="t3-upi-row">
            <dt>Plan</dt>
            <dd>{data.plan_name || 'Gym membership'}</dd>
          </div>
          {data.duration_months ? (
            <div className="t3-upi-row">
              <dt>Duration</dt>
              <dd>
                {data.duration_months} month{data.duration_months > 1 ? 's' : ''}
              </dd>
            </div>
          ) : null}
          <div className="t3-upi-row">
            <dt>Paid via</dt>
            <dd>UPI</dd>
          </div>
          {data.autopay ? (
            <div className="t3-upi-row">
              <dt>Auto-pay</dt>
              <dd>On — renews automatically</dd>
            </div>
          ) : null}
          <div className="t3-upi-row">
            <dt>Reference</dt>
            <dd className="mono" data-testid="upi-reference">
              {reference}
            </dd>
          </div>
          {showOrderRow ? (
            <div className="t3-upi-row">
              <dt>Order</dt>
              <dd className="mono">{orderId}</dd>
            </div>
          ) : null}
        </dl>
        <span className="t3-upi-status">
          <ShieldCheck size={12} aria-hidden /> Verified by the Club T3 GYM server
        </span>
        <p className="t3-upi-note">
          Website receipt · This receipt appears on the Club T3 GYM site only after our server confirms the UPI payment. It is not a
          bank or UPI app notification.
        </p>
      </div>
    </div>
  );
}

export default function PaymentStatusClient({ mode }: { mode: 'success' | 'failed' }) {
  const sp = useSearchParams();
  const orderId = sp.get('order_id') || '';
  const [data, setData] = useState<StatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState(0);
  // D-064: a guest checkout saved its details in sessionStorage; after the payment is confirmed the
  // buyer is on the member list and is sent to the sign-up page with those details pre-filled.
  const [guestHandoff, setGuestHandoff] = useState<CheckoutSignupHandoff | null>(null);

  useEffect(() => {
    let cancelled = false;
    try {
      const raw = window.sessionStorage.getItem(CHECKOUT_SIGNUP_KEY);
      if (!raw || !orderId) return;
      const h = parseCheckoutHandoff(raw, orderId);
      if (h && !cancelled) setGuestHandoff(h);
    } catch {
      /* storage blocked: the signup link is simply not shown */
    }
  }, [orderId]);

  useEffect(() => {
    if (!orderId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let count = 0;

    async function poll() {
      count += 1;
      try {
        const res = await fetch(`/api/payments/status?order_id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const out = (await res.json().catch(() => ({}))) as StatusData;
        if (cancelled) return;
        setData(out);
        setAttempts(count);
        const st = out.payment_status;
        // 'refund_pending' is not final: the refund may still complete (-> refunded). While it is pending,
        // keep checking more slowly for a few minutes because opening this page is also a retry trigger for
        // a refund that hit a temporary gateway error.
        const final = !res.ok || st === 'captured' || st === 'failed' || st === 'refunded' || st === 'cancelled';
        if (final) {
          setLoading(false);
          return;
        }
        if (st === 'refund_pending' && count >= 12) {
          if (count >= 40) {
            setLoading(false);
            return;
          }
          timer = setTimeout(poll, 15000);
          return;
        }
        if (count >= 12) {
          setLoading(false);
          return;
        }
      } catch {
        if (cancelled) return;
        if (count >= 12) {
          setLoading(false);
          return;
        }
      }
      timer = setTimeout(poll, 2500);
    }
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [orderId]);

  if (!orderId) {
    return (
      <div className="card max-w-2xl p-6 md:p-8" data-guide-id="payment-receipt">
        <p className="kicker">No order reference</p>
        <h2 className="display-italic mt-2 text-3xl text-paper">We could not find an order to show.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          If money was deducted, please call the gym with your payment reference and the team will check it for you.
        </p>
        <Actions />
      </div>
    );
  }

  const st = data?.payment_status;
  const ms = String(data?.membership_status || '').toLowerCase();
  const paymentReceived = st === 'captured';
  // A captured payment is only a finished success when the membership it paid for is actually active.
  // A payment captured against a closed (cancelled/refunded) or otherwise inactive membership must never
  // show "membership is active" — it is parked for the gym to check with Razorpay and refund.
  const membershipNotActive = paymentReceived && !['active', 'expiring'].includes(ms);
  const captured = paymentReceived && !membershipNotActive;
  const refundPending = st === 'refund_pending';
  const failed = st === 'failed' || st === 'cancelled' || st === 'refunded';
  const pending = loading || !st || !(captured || failed || membershipNotActive);
  const exhausted = !loading && attempts >= 12 && pending;
  const upiCaptured = captured && !pending && data?.payment_method === 'upi';

  return (
    <div className="card max-w-2xl p-6 md:p-8" data-guide-id="payment-receipt">
      {pending && !failed && !refundPending ? (
        <>
          <div className="flex items-center gap-3">
            <Loader2 size={26} className="animate-spin text-volt" aria-hidden />
            <p className="kicker">Checking payment</p>
          </div>
          <h2 className="display-italic mt-3 text-3xl text-paper md:text-4xl">Confirming with the payment gateway…</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {attempts > 0 && st !== 'captured'
              ? 'This can take a few seconds after payment. Please keep this page open — it updates automatically.'
              : 'Please keep this page open while we confirm your payment.'}
          </p>
          {exhausted ? (
            <p className="mt-3 text-sm leading-relaxed text-muted">
              The payment has not been confirmed yet. If money was deducted, call the gym with your order reference{' '}
              <span className="font-mono text-paper">{orderId}</span> — the team will check it with Razorpay and complete
              your membership or process a refund to the original payment method where due.
            </p>
          ) : null}
        </>
      ) : null}

      {refundPending ? (
        <>
          {exhausted ? <Clock size={28} className="text-orange" aria-hidden /> : <Loader2 size={26} className="animate-spin text-volt" aria-hidden />}
          <p className="kicker mt-3">Refund in progress</p>
          <h2 className="display-italic mt-2 text-3xl text-paper md:text-4xl">A refund for this payment is being processed.</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {exhausted
              ? 'This is taking longer than usual. Please call the gym with your order reference if you need an update.'
              : 'This page updates automatically once the bank confirms the refund. It can take a few working days to reflect in your account.'}
          </p>
          <p className="mt-2 text-xs text-muted">
            Order reference: <span className="font-mono text-paper">{orderId}</span>
          </p>
          <Actions />
        </>
      ) : null}

      {captured && !pending ? (
        upiCaptured ? (
          <>
            <div className="mb-4 flex items-center gap-2">
              <CheckCircle2 size={22} className="text-volt" aria-hidden />
              <p className="kicker !text-volt">Payment confirmed · UPI receipt</p>
            </div>
            <UpiReceipt data={data || {}} orderId={orderId} />
            <h2 className="display-italic mt-5 text-center text-3xl text-paper md:text-4xl">Welcome! Your membership is active.</h2>
            <p className="mt-3 text-center text-sm leading-relaxed text-muted">
              Show this receipt at the gym front desk on your first visit. Create or sign in to your{' '}
              <Link href="/account" className="text-volt underline underline-offset-2">
                member account
              </Link>{' '}
              with the same email to see your membership, expiry and receipts.
            </p>
            {guestHandoff ? (
              <div className="mx-auto mt-4 max-w-md rounded-xl border border-volt/40 bg-volt/[0.06] px-4 py-3 text-center text-sm" data-testid="guest-signup-cta">
                <p>You are on the member list now. Create your password to finish signing up.</p>
                <Link
                  href={signupHrefForHandoff(guestHandoff)}
                  className="mt-1 font-semibold text-volt underline underline-offset-2"
                >
                  Go to sign up with your details pre-filled
                </Link>
              </div>
            ) : null}
            <Actions />
          </>
        ) : (
          <>
            <CheckCircle2 size={30} className="text-volt" aria-hidden />
            <p className="kicker mt-3">Payment confirmed</p>
            <h2 className="display-italic mt-2 text-3xl text-paper md:text-4xl">Welcome! Your membership is active.</h2>
            <dl className="mt-5 space-y-2 rounded-2xl border border-line bg-ink/50 p-4 text-sm">
              {data?.plan_name ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Plan</dt>
                  <dd className="font-semibold text-paper">{data.plan_name}</dd>
                </div>
              ) : null}
              {typeof data?.amount_inr === 'number' ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Amount paid</dt>
                  <dd className="font-semibold text-paper">{formatINR(data.amount_inr)}</dd>
                </div>
              ) : null}
              {data?.duration_months ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Duration</dt>
                  <dd className="font-semibold text-paper">{data.duration_months} months</dd>
                </div>
              ) : null}
              {data?.autopay ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Auto-pay</dt>
                  <dd className="font-semibold text-paper">On - renews automatically, cancel anytime in your account</dd>
                </div>
              ) : null}
              {data?.payment_method ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Paid via</dt>
                  <dd className="font-semibold capitalize text-paper">{data.payment_method.replace(/_/g, ' ')}</dd>
                </div>
              ) : null}
              {data?.payment_reference ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Payment reference</dt>
                  <dd className="break-all text-right font-mono text-xs text-paper">{data.payment_reference}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Order reference</dt>
                <dd className="font-mono text-xs text-paper">{orderId}</dd>
              </div>
            </dl>
            {guestHandoff ? (
              <div className="mt-4 rounded-xl border border-volt/40 bg-volt/[0.06] px-4 py-3 text-sm" data-testid="guest-signup-cta">
                <p>You are on the member list now. Create your password to finish signing up.</p>
                <Link
                  href={signupHrefForHandoff(guestHandoff)}
                  className="mt-1 font-semibold text-volt underline underline-offset-2"
                >
                  Go to sign up with your details pre-filled
                </Link>
              </div>
            ) : null}
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Show this confirmation at the gym front desk on your first visit. Create or sign in to your{' '}
              <Link href="/account" className="text-volt underline underline-offset-2">
                member account
              </Link>{' '}
              with the same email to see your membership, expiry and receipts.
            </p>
            <Actions />
          </>
        )
      ) : null}

      {membershipNotActive ? (
        <>
          <Clock size={30} className="text-orange" aria-hidden />
          <p className="kicker mt-3 text-orange">Payment received · membership not active</p>
          <h2 className="display-italic mt-2 text-3xl text-paper md:text-4xl">
            {ms === 'cancelled' || ms === 'refunded'
              ? 'Your payment was received, but this membership is closed.'
              : 'Your payment was received, but the membership is not active.'}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            No active membership is linked to this payment right now. Call the gym with your order reference{' '}
            <span className="font-mono text-paper">{orderId}</span> — the team will check it with Razorpay and resolve it:
            activate the membership if it is valid, or process a refund to the original payment method where due.
          </p>
          {typeof data?.amount_inr === 'number' ? (
            <p className="mt-2 text-xs text-muted">
              Amount: <span className="font-semibold text-paper">{formatINR(data.amount_inr)}</span>
            </p>
          ) : null}
          <Actions />
        </>
      ) : null}

      {failed ? (
        <>
          <XCircle size={30} className="text-orange" aria-hidden />
          <p className="kicker mt-3 text-orange">Payment not completed</p>
          <h2 className="display-italic mt-2 text-3xl text-paper md:text-4xl">
            {st === 'refunded' ? 'This payment has been refunded.' : 'The payment did not go through.'}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {st === 'refunded'
              ? 'A refund has been recorded for this order. It may take a few working days to reflect in your account depending on your bank.'
              : 'No membership was activated for this order. If money was deducted from your account, it is usually reversed automatically by your bank — if not, call the gym with your order reference and the team will check it with Razorpay and process a refund to the original payment method where due.'}
          </p>
          <p className="mt-2 text-xs text-muted">
            Order reference: <span className="font-mono text-paper">{orderId}</span>
          </p>
          <Actions showRetry />
        </>
      ) : null}

      {!pending && !captured && !failed && data?.error ? (
        <>
          <Clock size={28} className="text-orange" aria-hidden />
          <h2 className="display-italic mt-3 text-3xl text-paper">We could not load this order.</h2>
          <p className="mt-2 text-sm text-muted">{data.error}. If money was deducted, call the gym with your payment reference.</p>
          <Actions />
        </>
      ) : null}
    </div>
  );
}

function Actions({ showRetry = false }: { showRetry?: boolean }) {
  return (
    <div className="mt-6 flex flex-wrap gap-3">
      {showRetry ? (
        <Link href="/checkout" className="btn btn-volt px-5 py-2.5 text-sm">
          Try payment again <ArrowRight size={15} aria-hidden />
        </Link>
      ) : null}
      <Link href="/membership" className="btn btn-ghost px-5 py-2.5 text-sm">
        Membership details
      </Link>
      <a href={SITE.phoneTel} className="btn btn-ghost px-5 py-2.5 text-sm">
        <Phone size={15} aria-hidden /> {SITE.phoneDisplay}
      </a>
      <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
        <MessageCircle size={15} aria-hidden /> WhatsApp
      </a>
    </div>
  );
}
