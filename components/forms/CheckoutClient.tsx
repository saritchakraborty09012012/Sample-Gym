'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, CreditCard, Loader2, MessageCircle, Phone, RefreshCw, ShieldCheck } from 'lucide-react';
import { SITE, formatINR } from '@/lib/site';
import { captureAttribution, firePixel, getAttribution } from '@/lib/tracking-client';
import CardPreview from './CardPreview';

type PayablePlan = {
  slug: string;
  name: string;
  description: string | null;
  duration_months: number;
  price_inr: number;
  joining_fee_inr: number | null;
  features: string[];
};

type CheckoutResponse = {
  ok?: boolean;
  code?: string;
  error?: string;
  mode?: 'mock' | 'razorpay';
  order_id?: string;
  subscription_id?: string;
  autopay?: boolean;
  purpose?: string;
  amount_inr?: number;
  event_id?: string;
  key_id?: string;
  mock?: { payment_id: string; signature: string };
  prefill?: { name: string; email: string; contact: string };
  plan?: { slug: string; name: string; duration_months: number };
};

type VerifyResponse = { ok?: boolean; code?: string; event_id?: string | null; error?: string; duplicate?: boolean };

type VerifyIds = { order_id?: string; subscription_id?: string; payment_id: string; signature: string };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

let razorpayLoading: Promise<void> | null = null;
function loadRazorpay(): Promise<void> {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve();
  if (razorpayLoading) return razorpayLoading;
  razorpayLoading = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      razorpayLoading = null;
      reject(new Error('Could not load the payment window. Check your connection and try again.'));
    };
    document.body.appendChild(s);
  });
  return razorpayLoading;
}

function tenDigitPhone(value: string | null | undefined) {
  const digits = (value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export default function CheckoutClient({ plans, autopayPlans = [] }: { plans: PayablePlan[]; autopayPlans?: string[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const initialSlug = sp.get('plan') || '';
  const [slug, setSlug] = useState(() => (plans.some((p) => p.slug === initialSlug) ? initialSlug : plans[0]?.slug || ''));
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [autopay, setAutopay] = useState(false);
  const [token, setToken] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [blockedActive, setBlockedActive] = useState(false);

  useEffect(() => {
    captureAttribution();
    // D-045: signed-in members are prefilled and their checkout is linked to their account (renew / switch / autopay).
    let saved = '';
    try {
      saved = window.sessionStorage.getItem('t3_member_token') || '';
    } catch {
      return;
    }
    if (!saved) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/account/me', { method: 'POST', headers: { Authorization: `Bearer ${saved}` } });
        if (!res.ok) return;
        const out = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          profile?: { full_name?: string | null; phone?: string | null; email?: string | null };
        };
        if (cancelled || !out.ok) return;
        setToken(saved);
        setMemberEmail(out.profile?.email || '');
        setName((v) => v || out.profile?.full_name || '');
        setPhone((v) => v || tenDigitPhone(out.profile?.phone));
        setEmail((v) => v || out.profile?.email || '');
      } catch {
        /* guest checkout still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const plan = useMemo(() => plans.find((p) => p.slug === slug) || null, [plans, slug]);
  const canAutopay = Boolean(token && plan && autopayPlans.includes(plan.slug));
  const useAutopay = canAutopay && autopay;

  if (plans.length === 0) {
    return (
      <div className="card max-w-2xl p-6 md:p-8">
        <p className="kicker">Online checkout is opening soon</p>
        <h2 className="display-italic mt-3 text-3xl text-paper md:text-4xl">Join today at the gym or on WhatsApp.</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted md:text-base">
          Our three membership plans are live on the Membership page. Online payment on this website will switch on shortly -
          until then, message us on WhatsApp or visit the gym desk and the team will get you started. Please do not send money
          to any link that is not from the gym.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/membership" className="btn btn-volt">
            View membership plans <ArrowRight size={16} aria-hidden />
          </Link>
          <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            <MessageCircle size={16} aria-hidden /> WhatsApp
          </a>
          <a href={SITE.phoneTel} className="btn btn-ghost">
            <Phone size={16} aria-hidden /> Call {SITE.phoneDisplay}
          </a>
        </div>
      </div>
    );
  }

  async function verifyPayment(data: CheckoutResponse, ids: VerifyIds) {
    const ref = ids.subscription_id || ids.order_id || '';
    const res = await fetch('/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: ids.order_id || '',
        razorpay_subscription_id: ids.subscription_id || '',
        razorpay_payment_id: ids.payment_id,
        razorpay_signature: ids.signature,
      }),
    });
    const out = (await res.json().catch(() => ({}))) as VerifyResponse;
    if (!res.ok || !out.ok) {
      // Payment is still awaiting capture / gateway confirmation: the success page polls until the
      // signed webhook settles it (or shows a clear "not confirmed yet" message after its retries).
      if (out.code === 'payment_pending' || out.code === 'gateway_unavailable') {
        router.push(`/payment/success?order_id=${encodeURIComponent(ref)}&pending=1`);
        return;
      }
      router.push(`/payment/failed?order_id=${encodeURIComponent(ref)}&reason=verification`);
      return;
    }
    if (out.event_id && data.event_id) {
      firePixel('Purchase', out.event_id, { value: data.amount_inr, currency: 'INR', content_name: data.plan?.slug });
    }
    router.push(`/payment/success?order_id=${encodeURIComponent(ref)}`);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !plan) return;
    setError('');
    setNotice('');
    setBlockedActive(false);
    if (!consent) {
      setError('Please accept the terms and privacy consent to continue.');
      return;
    }
    setBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          plan_slug: plan.slug,
          name,
          phone,
          email,
          consent,
          autopay: useAutopay,
          ...getAttribution(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as CheckoutResponse;
      if (!res.ok || !data.ok || (!data.order_id && !data.subscription_id)) {
        if (data.code === 'autopay_unavailable' || data.code === 'login_required') setAutopay(false);
        // D-066: the email already has an active membership - no second payment is accepted.
        setBlockedActive(data.code === 'already_active');
        setError(
          data.error ||
            (data.code === 'already_active'
              ? 'This email already has an active membership. You can buy a new plan once it expires.'
              : 'Could not start checkout. Please call or WhatsApp the gym.'),
        );
        setBusy(false);
        return;
      }
      if (data.event_id) {
        firePixel('InitiateCheckout', data.event_id, {
          value: data.amount_inr,
          currency: 'INR',
          content_name: plan.slug,
        });
      }

      // D-064: for a guest buyer, remember the checkout details so the success page can send them
      // straight to /account/signup pre-filled once the payment is captured (they just set a password).
      if (!token) {
        try {
          window.sessionStorage.setItem(
            't3_checkout_signup',
            JSON.stringify({
              order_id: data.order_id || data.subscription_id || '',
              email: (data.prefill?.email || email || '').trim().toLowerCase(),
              name: (data.prefill?.name || name || '').trim(),
              phone: tenDigitPhone(data.prefill?.contact || phone),
            }),
          );
        } catch {
          /* storage blocked: the success page still links to sign-up */
        }
      }

      if (data.mode === 'mock' && data.mock && data.order_id) {
        setNotice('Test mode: verifying a simulated payment (no real money moves).');
        await verifyPayment(data, {
          order_id: data.order_id,
          payment_id: data.mock.payment_id,
          signature: data.mock.signature,
        });
        return;
      }

      if (data.mode === 'razorpay' && data.key_id && (data.order_id || data.subscription_id)) {
        try {
          await loadRazorpay();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not load the payment window.');
          setBusy(false);
          return;
        }
        const options: Record<string, unknown> = {
          key: data.key_id,
          currency: 'INR',
          name: 'Club T3 GYM - Sector 4 Branch',
          description: `${plan.name} - ${plan.duration_months} month${plan.duration_months > 1 ? 's' : ''}${data.subscription_id ? ' (auto-pay)' : ''}`,
          prefill: data.prefill || { name, email, contact: phone },
          notes: { plan_slug: plan.slug },
          theme: { color: '#c8f53b' },
          handler: (resp: {
            razorpay_order_id?: string;
            razorpay_subscription_id?: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            if (resp.razorpay_subscription_id) {
              // Autopay mandate: the signature is HMAC(payment_id|subscription_id).
              void verifyPayment(data, {
                subscription_id: resp.razorpay_subscription_id,
                payment_id: resp.razorpay_payment_id,
                signature: resp.razorpay_signature,
              });
            } else if (resp.razorpay_order_id) {
              // One-time order: the signature is HMAC(order_id|payment_id).
              void verifyPayment(data, {
                order_id: resp.razorpay_order_id,
                payment_id: resp.razorpay_payment_id,
                signature: resp.razorpay_signature,
              });
            } else {
              router.push(`/payment/failed?order_id=${encodeURIComponent(data.subscription_id || data.order_id || '')}&reason=verification`);
            }
          },
          modal: {
            ondismiss: () => {
              setBusy(false);
              setNotice('Payment window closed. No money was deducted - you can try again whenever you are ready.');
            },
          },
        };
        if (data.subscription_id) {
          // Subscription checkout: the amount and first charge come from the Razorpay plan, not from the browser.
          options.subscription_id = data.subscription_id;
        } else {
          options.order_id = data.order_id;
          options.amount = (data.amount_inr || plan.price_inr) * 100;
        }
        const rzp = new window.Razorpay!(options);
        rzp.open();
        return;
      }

      setError('Unexpected checkout response. Please call the gym.');
      setBusy(false);
    } catch {
      setError('Network error. Please check your connection or call the gym.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
      <div className="space-y-6" data-guide-id="checkout-form">
        <div className="card p-6">
          <p className="kicker">1 - Choose your plan</p>
          <div className="mt-4 grid gap-3">
            {plans.map((p) => {
              const active = p.slug === slug;
              return (
                <label
                  key={p.slug}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${
                    active ? 'border-volt bg-volt/[0.06]' : 'border-line bg-ink/40 hover:border-volt/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="plan"
                    value={p.slug}
                    checked={active}
                    onChange={() => setSlug(p.slug)}
                    className="mt-1 h-4 w-4 accent-volt"
                  />
                  <span className="flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-display text-xl font-bold uppercase tracking-wide text-paper">{p.name}</span>
                      <span className="font-display text-2xl font-bold text-volt">{formatINR(p.price_inr)}</span>
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      {p.duration_months} month{p.duration_months > 1 ? 's' : ''}
                      {p.joining_fee_inr ? ` - joining fee ${formatINR(p.joining_fee_inr)} (payable at the gym desk, not online)` : ''}
                    </span>
                    {p.description ? <span className="mt-1 block text-xs leading-relaxed text-muted/85">{p.description}</span> : null}
                    {p.features.length > 0 ? (
                      <span className="mt-2 grid gap-1 text-xs text-paper/80">
                        {p.features.slice(0, 4).map((f) => (
                          <span key={f} className="flex gap-1.5">
                            <Check size={13} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {f}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="card p-6">
          <p className="kicker">2 - Your details</p>
          {memberEmail ? (
            <p className="mt-3 rounded-xl border border-volt/30 bg-volt/5 px-4 py-2.5 text-xs leading-relaxed text-paper" data-testid="member-checkout-note">
              Paying as <span className="font-semibold">{memberEmail}</span> - this payment will be linked to your member account once
              verified. If your membership is still active, checkout will ask you to wait until it expires.
            </p>
          ) : null}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="co-name" className="label">
                Full name
              </label>
              <input id="co-name" name="name" type="text" required minLength={2} maxLength={80} autoComplete="name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="As you want it on the membership" />
            </div>
            <div>
              <label htmlFor="co-phone" className="label">
                Mobile number
              </label>
              <input id="co-phone" name="phone" type="tel" inputMode="numeric" required autoComplete="tel" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile number" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="co-email" className="label">
                Email
              </label>
              <input id="co-email" name="email" type="email" required maxLength={120} autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              <p className="mt-1.5 text-xs text-muted">Used for your receipt and to link this membership to your account.</p>
            </div>
          </div>
          {canAutopay ? (
            <label data-guide-id="checkout-autopay" className="mt-4 flex items-start gap-3 rounded-2xl border border-line bg-ink/40 p-4 text-xs leading-relaxed text-muted">
              <input
                type="checkbox"
                checked={autopay}
                onChange={(e) => setAutopay(e.target.checked)}
                data-testid="autopay-toggle"
                className="mt-0.5 h-4 w-4 shrink-0 accent-volt"
              />
              <span>
                <span className="flex items-center gap-1.5 font-semibold text-paper">
                  <RefreshCw size={13} className="text-volt" aria-hidden /> Auto-pay (recurring) - renew automatically
                </span>
                <span className="mt-1 block">
                  Sets up a secure autopay mandate on your card / UPI. {formatINR(plan ? plan.price_inr : 0)} is charged now and again
                  every {plan?.duration_months} month{(plan?.duration_months || 1) > 1 ? 's' : ''} until you cancel. You can cancel
                  anytime from your member account - your membership stays active until the period you have paid for ends.
                </span>
              </span>
            </label>
          ) : null}
          <label className="mt-4 flex items-start gap-3 text-xs leading-relaxed text-muted">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-volt" />
            <span>
              I confirm the details above are correct and I accept the{' '}
              <Link href="/terms" className="text-volt underline underline-offset-2">
                Terms of Use
              </Link>
              ,{' '}
              <Link href="/privacy" className="text-volt underline underline-offset-2">
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link href="/refunds" className="text-volt underline underline-offset-2">
                Refund Policy
              </Link>
              .
            </span>
          </label>
        </div>

        <CardPreview />
      </div>

      <aside className="card p-6 lg:sticky lg:top-24" data-guide-id="checkout-summary">
        <p className="kicker">Order summary</p>
        {plan ? (
          <>
            <h2 className="display-italic mt-2 text-3xl text-paper">{plan.name}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Duration</dt>
                <dd className="font-semibold text-paper">
                  {plan.duration_months} month{plan.duration_months > 1 ? 's' : ''}
                </dd>
              </div>
              {plan.joining_fee_inr ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Joining fee</dt>
                  <dd className="text-right text-xs font-semibold text-paper">
                    {formatINR(plan.joining_fee_inr)} - payable at the gym desk, not online
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3 border-t border-line pt-3">
                <dt className="font-bold text-paper">{useAutopay ? 'Charged now, then auto-pay' : 'Payable now'}</dt>
                {/* Only the plan price is charged online (Razorpay order / subscription amount is plan.price_inr). */}
                <dd className="font-display text-3xl font-bold text-volt">{formatINR(plan.price_inr)}</dd>
              </div>
              {useAutopay ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Renews</dt>
                  <dd className="font-semibold text-paper">
                    Every {plan.duration_months} month{plan.duration_months > 1 ? 's' : ''} until cancelled
                  </dd>
                </div>
              ) : null}
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              The amount is calculated on the server from the gym&apos;s database - never from your browser.
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">Select a plan to see the summary.</p>
        )}

        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            {error}
          </p>
        ) : null}
        {blockedActive ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost px-4 py-2 text-xs">
              <MessageCircle size={14} aria-hidden /> WhatsApp the gym
            </a>
            <a href={SITE.phoneTel} className="btn btn-ghost px-4 py-2 text-xs">
              <Phone size={14} aria-hidden /> Call {SITE.phoneDisplay}
            </a>
          </div>
        ) : null}
        {notice ? (
          <p role="status" className="mt-4 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
            {notice}
          </p>
        ) : null}

        <button type="submit" disabled={busy} className="btn btn-volt mt-5 w-full disabled:opacity-70">
          {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : <CreditCard size={17} aria-hidden />}
          {busy ? 'Starting secure payment.' : useAutopay ? 'Set up auto-pay' : 'Continue to payment'}
        </button>
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden />
          Payment is verified on our server before your membership activates. Need help? Call{' '}
          <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
            {SITE.phoneDisplay}
          </a>
          .
        </p>
      </aside>
    </form>
  );
}
