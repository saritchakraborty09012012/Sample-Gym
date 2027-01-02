'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Dumbbell, Loader2, UserRound } from 'lucide-react';
import { notifyAuthChanged } from '@/lib/admin-session';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { normalizeEmail } from '@/lib/account-rules';

const MEMBER_TOKEN_KEY = 't3_member_token';

export default function MemberLoginForm({
  supabaseConfigured,
  variant = 'member',
}: {
  supabaseConfigured: boolean;
  /** D-061: "trainer" is the trainer-only login (same Supabase auth, opens /account trainer profile). */
  variant?: 'member' | 'trainer';
}) {
  const router = useRouter();
  const isTrainer = variant === 'trainer';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError('Member accounts are not configured on this deployment yet. Please call the gym for membership help.');
      return;
    }
    const normalized = normalizeEmail(email);
    setEmail(normalized);
    setBusy(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: normalized, password });
      if (authError || !data.session) {
        if (authError?.status === 429) setError('Too many sign-in attempts. Please wait a minute and try again.');
        else setError(authError?.message || 'Could not sign in. Check your email and password.');
        return;
      }
      // Confirm the account is live (not removed by the gym) before storing the session.
      const res = await fetch('/api/account/me', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string; account_kind?: string; is_trainer?: boolean };
      if (!res.ok) {
        setError(out.error || (isTrainer ? 'Could not open your trainer account.' : 'Could not open your member account.'));
        return;
      }
      if (isTrainer && out.account_kind !== 'trainer' && !out.is_trainer) {
        // A member/admin login must not be treated as a trainer login here.
        try {
          await getBrowserSupabase()?.auth.signOut({ scope: 'local' });
        } catch {
          /* noop */
        }
        setError('This email is not a trainer login. Use the member login for a member account.');
        return;
      }
      try {
        window.sessionStorage.setItem(MEMBER_TOKEN_KEY, data.session.access_token);
      } catch {
        /* storage blocked */
      }
      notifyAuthChanged();
      setPassword('');
      router.push('/account');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card mx-auto max-w-md p-6 md:p-8" data-login-variant={variant}>
      {isTrainer ? <Dumbbell size={28} className="text-volt" aria-hidden /> : <UserRound size={28} className="text-volt" aria-hidden />}
      <p className="kicker mt-3">{isTrainer ? 'Trainer login' : 'Member login'}</p>
      <h2 className="display-italic mt-2 text-3xl text-paper">{isTrainer ? 'Trainer sign in.' : 'Welcome back.'}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {isTrainer
          ? 'Log in with the email the gym added to your trainer profile and the password you created. A trainer login opens your trainer profile only — it does not open the admin dashboard.'
          : 'Log in with the email the gym added for you and the password you created.'}
      </p>
      {!supabaseConfigured ? (
        <p className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {isTrainer ? 'Trainer logins are not configured yet.' : 'Member accounts are not configured yet.'} Please call the gym on 086034 26251 for
          help.
        </p>
      ) : null}
      <form onSubmit={signIn} className="mt-5 space-y-4">
        <div>
          <label htmlFor="ml-email" className="label">
            Email
          </label>
          <input
            id="ml-email"
            type="email"
            required
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="field lowercase"
            value={email}
            onChange={(e) => setEmail(normalizeEmail(e.target.value))}
            placeholder="you@example.com"
          />
        </div>
        <div>
          <label htmlFor="ml-password" className="label">
            Password
          </label>
          <input
            id="ml-password"
            type="password"
            required
            autoComplete="current-password"
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
          />
        </div>
        {error ? (
          <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
          {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
          {busy ? 'Signing in…' : isTrainer ? 'Log in to trainer account' : 'Log in to member account'}
        </button>
      </form>
      {isTrainer ? (
        <>
          <p className="mt-5 text-xs leading-relaxed text-muted">
            New trainer?{' '}
            <Link href="/trainer/signup" className="font-semibold text-volt underline underline-offset-2">
              Create your trainer login
            </Link>{' '}
            with the email the gym added to your trainer profile.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Not a trainer?{' '}
            <Link href="/account/login" className="font-semibold text-volt underline underline-offset-2">
              Member login
            </Link>{' '}
            ·{' '}
            <Link href="/admin" className="font-semibold text-volt underline underline-offset-2">
              Admin login
            </Link>
          </p>
        </>
      ) : (
        <p className="mt-5 text-xs leading-relaxed text-muted">
          New member?{' '}
          <Link href="/account/signup" className="font-semibold text-volt underline underline-offset-2">
            Create your member account
          </Link>{' '}
          with the email the gym added for you. Gym trainer?{' '}
          <Link href="/trainer" className="font-semibold text-volt underline underline-offset-2">
            Trainer login
          </Link>
          .
        </p>
      )}
    </div>
  );
}
