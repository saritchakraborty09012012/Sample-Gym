'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, LogOut, RefreshCw, UserRound, XCircle } from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { SITE, formatINR } from '@/lib/site';

type Membership = {
  id: string;
  status: string;
  start_date: string | null;
  expiry_date: string | null;
  auto_renew: boolean;
  price_paid_inr: number | null;
  has_subscription: boolean;
  cancelled_at: string | null;
  plan_name: string | null;
  plan_slug: string | null;
  duration_months: number | null;
  created_at: string;
};
type Payment = {
  id: string;
  amount_inr: number;
  status: string;
  gateway: string;
  method: string | null;
  razorpay_payment_id: string | null;
  created_at: string;
  verified_at: string | null;
  plan_name: string | null;
  membership_id: string | null;
};
type MeData = {
  profile: { id: string; email: string | null; full_name: string | null; phone: string | null; role: string };
  memberships: Membership[];
  payments: Payment[];
};

const TOKEN_KEY = 't3_member_token';

const STATUS_STYLES: Record<string, string> = {
  active: 'border-volt/40 bg-volt/10 text-volt',
  expiring: 'border-orange/40 bg-orange/10 text-orange',
  pending_payment: 'border-white/20 bg-white/5 text-paper/80',
  pending_activation: 'border-white/20 bg-white/5 text-paper/80',
  expired: 'border-white/15 bg-white/5 text-muted',
  cancelled: 'border-white/15 bg-white/5 text-muted',
  refunded: 'border-white/15 bg-white/5 text-muted',
};

export default function AccountClient({ supabaseConfigured }: { supabaseConfigured: boolean }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [me, setMe] = useState<MeData | null>(null);
  const [loadingMe, setLoadingMe] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionBusy, setActionBusy] = useState('');

  const loadMe = useCallback(async (t: string) => {
    setLoadingMe(true);
    try {
      const res = await fetch('/api/account/me', { method: 'POST', headers: { Authorization: `Bearer ${t}` } });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & MeData;
      if (!res.ok || !data.ok) {
        if (res.status === 401) {
          window.sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setMe(null);
          setError('Your session expired. Please sign in again.');
          return;
        }
        setError(data.error || 'Could not load your account.');
        return;
      }
      setMe(data);
      setEditName(data.profile.full_name || '');
      setEditPhone(data.profile.phone || '');
    } catch {
      setError('Network error while loading your account.');
    } finally {
      setLoadingMe(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(TOKEN_KEY);
      if (saved) {
        setToken(saved);
        void loadMe(saved);
      }
    } catch {
      /* storage blocked */
    }
  }, [loadMe]);

  async function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setInfo('');
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError('Member accounts are not configured on this deployment yet. Please call the gym for membership help.');
      return;
    }
    setBusy(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError || !data.session) {
        setError(authError?.message || 'Could not sign in. Check your email and password.');
        return;
      }
      setToken(data.session.access_token);
      setPassword('');
      try {
        window.sessionStorage.setItem(TOKEN_KEY, data.session.access_token);
      } catch {
        /* storage blocked */
      }
      await loadMe(data.session.access_token);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function signUp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setInfo('');
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError('Member accounts are not configured on this deployment yet. Please call the gym for membership help.');
      return;
    }
    setBusy(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim(), phone: phone.trim() } },
      });
      if (authError) {
        setError(authError.message || 'Could not create your account.');
        return;
      }
      if (data.session) {
        setToken(data.session.access_token);
        setPassword('');
        window.sessionStorage.setItem(TOKEN_KEY, data.session.access_token);
        await loadMe(data.session.access_token);
      } else {
        setInfo('Account created. Check your email for the confirmation link, then sign in here.');
        setMode('signin');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    try {
      const supabase = getBrowserSupabase();
      void supabase?.auth.signOut();
    } catch {
      /* noop */
    }
    window.sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setMe(null);
    setInfo('');
    setError('');
  }

  async function accountAction(action: 'profile' | 'cancel' | 'renew', body: Record<string, unknown>) {
    if (!token) return;
    setActionMsg('');
    setError('');
    setActionBusy(action + (typeof body.membership_id === 'string' ? `:${body.membership_id}` : ''));
    try {
      const res = await fetch(`/api/account/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; redirect?: string };
      if (!res.ok || !data.ok) {
        setActionMsg(data.error || 'Could not complete that action.');
        return;
      }
      if (action === 'renew' && data.redirect) {
        router.push(data.redirect);
        return;
      }
      setActionMsg(
        action === 'profile' ? 'Profile saved.' : action === 'cancel' ? 'Your membership has been updated.' : 'Done.',
      );
      await loadMe(token);
    } catch {
      setActionMsg('Network error. Please try again.');
    } finally {
      setActionBusy('');
    }
  }

  /* ── signed out ─────────────────────────────────────────────────── */
  if (!token) {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8">
        <div className="flex gap-2 rounded-full border border-line bg-ink/60 p-1 text-sm font-bold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError('');
              setInfo('');
            }}
            className={`flex-1 rounded-full px-4 py-2 transition-colors ${mode === 'signin' ? 'bg-volt text-ink' : 'text-paper/80 hover:text-paper'}`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
              setInfo('');
            }}
            className={`flex-1 rounded-full px-4 py-2 transition-colors ${mode === 'signup' ? 'bg-volt text-ink' : 'text-paper/80 hover:text-paper'}`}
          >
            Create account
          </button>
        </div>

        {!supabaseConfigured ? (
          <p className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            Member accounts are not configured yet. Please call the gym on {SITE.phoneDisplay} for membership help.
          </p>
        ) : null}

        {mode === 'signin' ? (
          <form onSubmit={signIn} className="mt-5 space-y-4">
            <div>
              <label htmlFor="ac-email" className="label">
                Email
              </label>
              <input id="ac-email" type="email" required autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </div>
            <div>
              <label htmlFor="ac-password" className="label">
                Password
              </label>
              <input id="ac-password" type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
            </div>
            <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
              {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
              {busy ? 'Signing in…' : 'Sign in to your account'}
            </button>
          </form>
        ) : (
          <form onSubmit={signUp} className="mt-5 space-y-4">
            <div>
              <label htmlFor="su-name" className="label">
                Full name
              </label>
              <input id="su-name" type="text" required minLength={2} maxLength={80} autoComplete="name" className="field" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" />
            </div>
            <div>
              <label htmlFor="su-phone" className="label">
                Mobile number
              </label>
              <input id="su-phone" type="tel" inputMode="numeric" required autoComplete="tel" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile number" />
            </div>
            <div>
              <label htmlFor="su-email" className="label">
                Email
              </label>
              <input id="su-email" type="email" required autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </div>
            <div>
              <label htmlFor="su-password" className="label">
                Password
              </label>
              <input id="su-password" type="password" required minLength={8} autoComplete="new-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Use the same email you used at checkout to see your membership here. By creating an account you agree to our{' '}
              <Link href="/terms" className="text-volt underline underline-offset-2">
                Terms
              </Link>{' '}
              and{' '}
              <Link href="/privacy" className="text-volt underline underline-offset-2">
                Privacy Policy
              </Link>
              .
            </p>
            <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
              {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
              {busy ? 'Creating account…' : 'Create member account'}
            </button>
          </form>
        )}

        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            {error}
          </p>
        ) : null}
        {info ? (
          <p role="status" className="mt-4 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
            {info}
          </p>
        ) : null}

        <p className="mt-5 text-xs leading-relaxed text-muted">
          No account yet? You can still{' '}
          <Link href="/membership" className="text-volt underline underline-offset-2">
            see membership options
          </Link>{' '}
          or{' '}
          <Link href="/join" className="text-volt underline underline-offset-2">
            send an enquiry
          </Link>
          .
        </p>
      </div>
    );
  }

  /* ── signed in ──────────────────────────────────────────────────── */
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Signed in as <span className="font-semibold text-paper">{me?.profile.email || email}</span>
          {me?.profile.role === 'admin' ? (
            <Link href="/admin" className="ml-2 text-volt underline underline-offset-2">
              Open admin
            </Link>
          ) : null}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => token && loadMe(token)} disabled={loadingMe} className="btn btn-ghost px-4 py-2 text-sm">
            {loadingMe ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RefreshCw size={15} aria-hidden />} Refresh
          </button>
          <button type="button" onClick={signOut} className="btn btn-ghost px-4 py-2 text-sm">
            <LogOut size={15} aria-hidden /> Sign out
          </button>
        </div>
      </div>

      {actionMsg ? (
        <p role="status" className="rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
          {actionMsg}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {error}
        </p>
      ) : null}

      {loadingMe && !me ? (
        <div className="card flex items-center gap-3 p-6 text-sm text-muted">
          <Loader2 size={17} className="animate-spin text-volt" aria-hidden /> Loading your membership…
        </div>
      ) : null}

      {me ? (
        <>
          {/* Memberships */}
          <section className="card p-6">
            <p className="kicker">Your memberships</p>
            {me.memberships.length === 0 ? (
              <div className="mt-3 text-sm leading-relaxed text-muted">
                <p>No membership is linked to this account yet.</p>
                <p className="mt-1">
                  Bought a plan with this email? It will link automatically — tap Refresh. Otherwise{' '}
                  <Link href="/membership" className="text-volt underline underline-offset-2">
                    see membership details
                  </Link>{' '}
                  or{' '}
                  <Link href="/join" className="text-volt underline underline-offset-2">
                    send an enquiry
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <div className="mt-4 grid gap-4">
                {me.memberships.map((m) => {
                  const canCancel = ['active', 'expiring', 'pending_payment'].includes(m.status);
                  const canRenew = ['active', 'expiring', 'expired', 'lapsed'].includes(m.status);
                  return (
                    <article key={m.id} className="rounded-2xl border border-line bg-ink/50 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="display-italic text-2xl text-paper">{m.plan_name || 'Membership'}</h2>
                          <p className="mt-1 text-xs text-muted">
                            {m.start_date ? `Started ${m.start_date}` : 'Not started'}
                            {m.expiry_date ? ` · Valid until ${m.expiry_date}` : ''}
                            {m.auto_renew ? ' · Auto-renew on' : ''}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-3 py-1 text-[0.68rem] font-bold uppercase tracking-wider ${
                            STATUS_STYLES[m.status] || 'border-white/15 bg-white/5 text-muted'
                          }`}
                        >
                          {m.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        {m.price_paid_inr !== null ? (
                          <span className="font-display text-xl font-bold text-volt">{formatINR(m.price_paid_inr)}</span>
                        ) : null}
                        {canRenew ? (
                          <button
                            type="button"
                            disabled={actionBusy.startsWith('renew')}
                            onClick={() => accountAction('renew', { membership_id: m.id })}
                            className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
                          >
                            {actionBusy === `renew:${m.id}` ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null} Renew
                          </button>
                        ) : null}
                        {canCancel ? (
                          <button
                            type="button"
                            disabled={actionBusy.startsWith('cancel')}
                            onClick={() => {
                              const msg = m.auto_renew
                                ? 'Cancel the auto-renewal for this membership? Your access stays active until the expiry date.'
                                : 'Cancel this membership?';
                              if (window.confirm(msg)) void accountAction('cancel', { membership_id: m.id });
                            }}
                            className="btn btn-ghost px-4 py-2 text-sm disabled:opacity-60"
                          >
                            {actionBusy === `cancel:${m.id}` ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <XCircle size={15} aria-hidden />}
                            {m.auto_renew ? 'Cancel auto-renew' : 'Cancel membership'}
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Profile */}
          <section className="card p-6">
            <p className="kicker">Profile</p>
            <form
              className="mt-4 grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void accountAction('profile', { full_name: editName, phone: editPhone });
              }}
            >
              <div>
                <label htmlFor="pf-name" className="label">
                  Full name
                </label>
                <input id="pf-name" type="text" required minLength={2} maxLength={80} className="field" value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="pf-phone" className="label">
                  Mobile number
                </label>
                <input id="pf-phone" type="tel" inputMode="numeric" required className="field" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={actionBusy === 'profile'} className="btn btn-volt px-5 py-2.5 text-sm disabled:opacity-60">
                  {actionBusy === 'profile' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <UserRound size={15} aria-hidden />} Save profile
                </button>
              </div>
            </form>
          </section>

          {/* Payments / receipts */}
          <section className="card p-6">
            <p className="kicker">Payments &amp; receipts</p>
            {me.payments.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No payments on this account yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-muted">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-3 font-semibold">Date</th>
                      <th className="py-2 pr-3 font-semibold">Plan</th>
                      <th className="py-2 pr-3 font-semibold">Amount</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 font-semibold">Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {me.payments.map((p) => (
                      <tr key={p.id} className="border-b border-white/5 last:border-0">
                        <td className="py-3 pr-3 text-muted">{p.created_at?.slice(0, 10)}</td>
                        <td className="py-3 pr-3 text-paper">{p.plan_name || '—'}</td>
                        <td className="py-3 pr-3 font-semibold text-paper">{formatINR(p.amount_inr)}</td>
                        <td className="py-3 pr-3">
                          <span className="capitalize text-paper/85">{p.status.replace(/_/g, ' ')}</span>
                        </td>
                        <td className="py-3 font-mono text-xs text-muted">{p.razorpay_payment_id || p.id.slice(0, 8)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Need a receipt or have a billing question? Call the gym on{' '}
              <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
                {SITE.phoneDisplay}
              </a>{' '}
              with your payment reference. See our{' '}
              <Link href="/refunds" className="text-volt underline underline-offset-2">
                Refund Policy
              </Link>
              .
            </p>
          </section>
        </>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Link href="/membership" className="btn btn-ghost px-5 py-2.5 text-sm">
          Membership details <ArrowRight size={15} aria-hidden />
        </Link>
        <Link href="/trial" className="btn btn-ghost px-5 py-2.5 text-sm">
          Book a free trial
        </Link>
      </div>
    </div>
  );
}
