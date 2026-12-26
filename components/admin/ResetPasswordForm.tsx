'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { ArrowLeft, CheckCircle2, Link2Off, Loader2 } from 'lucide-react';

type Phase = 'checking' | 'ready' | 'invalid' | 'done';

export default function ResetPasswordForm() {
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: true, flowType: 'implicit' },
    });
  }, []);

  const [phase, setPhase] = useState<Phase>('checking');
  const [accountEmail, setAccountEmail] = useState('');
  const [invalidReason, setInvalidReason] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) {
      setPhase('invalid');
      setInvalidReason('Supabase auth is not configured on this deployment.');
      return;
    }
    let active = true;

    const readLinkError = () => {
      try {
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const q = new URLSearchParams(window.location.search);
        const raw = hash.get('error_description') || q.get('error_description') || hash.get('error') || q.get('error') || '';
        return raw.replace(/\+/g, ' ').trim();
      } catch {
        return '';
      }
    };

    const sub = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || !session) return;
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setAccountEmail(session.user.email || '');
        setPhase('ready');
        setError('');
      }
    });

    (async () => {
      try {
        const { data, error: err } = await supabase.auth.getSession();
        if (!active) return;
        if (data.session) {
          setAccountEmail(data.session.user.email || '');
          setPhase('ready');
          // Remove the one-time recovery tokens from the address bar / history.
          window.history.replaceState({}, '', '/admin/reset-password');
          return;
        }
        setPhase('invalid');
        setInvalidReason(readLinkError() || err?.message || 'This reset link is invalid, expired or has already been used.');
      } catch {
        if (!active) return;
        setPhase('invalid');
        setInvalidReason(readLinkError() || 'This reset link could not be processed.');
      }
    })();

    return () => {
      active = false;
      sub.data.subscription.unsubscribe();
    };
  }, [supabase]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !supabase) return;
    setError('');
    if (password.length < 6) {
      setError('Choose a password with at least 6 characters (Supabase minimum).');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) {
        setError(err.message || 'Could not update the password. Request a new reset link and try again.');
        return;
      }
      try {
        window.history.replaceState({}, '', '/admin/reset-password');
      } catch {
        /* ignore */
      }
      try {
        await supabase.auth.signOut();
      } catch {
        /* ignore */
      }
      setPassword('');
      setConfirm('');
      setPhase('done');
    } catch {
      setError('Network error while saving the new password. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (phase === 'checking') {
    return (
      <div className="card mx-auto max-w-md p-6 text-sm text-muted md:p-8">
        <span className="flex items-center gap-2">
          <Loader2 size={17} className="animate-spin text-volt" aria-hidden /> Checking your reset link…
        </span>
      </div>
    );
  }

  if (phase === 'invalid') {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8">
        <Link2Off size={28} className="text-orange" aria-hidden />
        <h2 className="display-italic mt-3 text-3xl text-paper">Link not valid.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {invalidReason} Reset links can only be used once and expire after a short time. Request a fresh link and open it in the same browser.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/admin/forgot-password" className="btn btn-volt px-4 py-2 text-sm">
            Request a new link
          </Link>
          <Link href="/admin" className="btn btn-ghost px-4 py-2 text-sm">
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8">
        <CheckCircle2 size={28} className="text-volt" aria-hidden />
        <h2 className="display-italic mt-3 text-3xl text-paper">Password updated.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {accountEmail ? (
            <>
              The password for <span className="font-semibold text-paper">{accountEmail}</span> has been changed.{' '}
            </>
          ) : (
            'Your password has been changed. '
          )}
          Sign in again with your new password.
        </p>
        <Link href="/admin" className="btn btn-volt mt-5 px-4 py-2 text-sm">
          Go to admin sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="card mx-auto max-w-md p-6 md:p-8">
      <p className="kicker">Admin password reset</p>
      <h2 className="display-italic mt-2 text-3xl text-paper">Choose a new password.</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {accountEmail ? (
          <>
            Setting a new password for <span className="font-semibold text-paper">{accountEmail}</span>.
          </>
        ) : (
          'Set a new password for your admin account.'
        )}
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="rp-pass" className="label">
            New password (at least 6 characters)
          </label>
          <input id="rp-pass" type="password" required minLength={6} maxLength={72} autoComplete="new-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div>
          <label htmlFor="rp-confirm" className="label">
            Confirm new password
          </label>
          <input id="rp-confirm" type="password" required minLength={6} maxLength={72} autoComplete="new-password" className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {error ? (
          <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
          {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null} {busy ? 'Updating password…' : 'Update password'}
        </button>
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-volt underline underline-offset-2 hover:text-volt-2">
          <ArrowLeft size={14} aria-hidden /> Back to admin sign in
        </Link>
      </form>
    </div>
  );
}
