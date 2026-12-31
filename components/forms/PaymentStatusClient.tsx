'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, CheckCircle2, Clock, Loader2, MessageCircle, Phone, XCircle } from 'lucide-react';
import { SITE, formatINR } from '@/lib/site';

type StatusData = {
  ok?: boolean;
  error?: string;
  payment_status?: string;
  amount_inr?: number;
  autopay?: boolean;
  membership_status?: string | null;
  plan_name?: string | null;
  duration_months?: number | null;
};

export default function PaymentStatusClient({ mode }: { mode: 'success' | 'failed' }) {
  const sp = useSearchParams();
  const orderId = sp.get('order_id') || '';
  const [data, setData] = useState<StatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState(0);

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
        // 'refund_pending' is not final: a refund can complete (-> refunded) or fail (-> captured again), so keep polling.
        const final = !res.ok || st === 'captured' || st === 'failed' || st === 'refunded' || st === 'cancelled';
        if (final || count >= 12) {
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
      <div className="card max-w-2xl p-6 md:p-8">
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
  const captured = st === 'captured';
  const refundPending = st === 'refund_pending';
  const failed = st === 'failed' || st === 'cancelled' || st === 'refunded';
  const pending = loading || !st || !(captured || failed);
  const exhausted = !loading && attempts >= 12 && pending;

  return (
    <div className="card max-w-2xl p-6 md:p-8">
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
              <span className="font-mono text-paper">{orderId}</span> and we will sort it out.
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
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Order reference</dt>
              <dd className="font-mono text-xs text-paper">{orderId}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            Show this confirmation at the gym front desk on your first visit. Create or sign in to your{' '}
            <Link href="/account" className="text-volt underline underline-offset-2">
              member account
            </Link>{' '}
            with the same email to see your membership, expiry and receipts.
          </p>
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
              : 'No membership was activated for this order. If money was deducted from your account, it is usually reversed automatically by your bank — if not, call the gym with your order reference.'}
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
