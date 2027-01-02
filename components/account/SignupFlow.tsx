'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Dumbbell, Loader2, ShieldCheck } from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { notifyAuthChanged, writeRememberPreference, writeStoredAdminSession } from '@/lib/admin-session';
import { dobProblem, isValidEmail, normalizeEmail, passwordProblem } from '@/lib/account-rules';

const MEMBER_TOKEN_KEY = 't3_member_token';

type Step = 'email' | 'details' | 'login';
type SignupKind = 'admin' | 'member' | 'trainer';
/** D-064: details pre-filled from a successful guest checkout (the buyer is already on the member list). */
export type SignupPrefill = { email?: string | null; name?: string | null; phone?: string | null };

const KIND_SIGNUP: Record<SignupKind, { href: string; label: string }> = {
  member: { href: '/account/signup', label: 'member sign-up' },
  admin: { href: '/admin/signup', label: 'admin sign-up' },
  trainer: { href: '/trainer/signup', label: 'trainer sign-up' },
};

const KIND_LOGIN: Record<SignupKind, string> = {
  member: '/account/login',
  admin: '/admin',
  trainer: '/trainer',
};

export default function SignupFlow({ kind, prefill }: { kind: SignupKind; prefill?: SignupPrefill }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(() => (prefill?.email ? normalizeEmail(prefill.email) : ''));
  const [phone, setPhone] = useState(() => (prefill?.phone ? (prefill.phone as string) : ''));
  const [dob, setDob] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  // Where the "Go to … sign-up" link points when the email belongs to a different account kind.
  const defaultOther = kind === 'admin' ? KIND_SIGNUP.member : kind === 'trainer' ? KIND_SIGNUP.member : KIND_SIGNUP.admin;
  const [otherSignup, setOtherSignup] = useState<{ href: string; label: string }>(defaultOther);

  const loginHref = KIND_LOGIN[kind];
  const otherSignupHref = otherSignup.href;
  const otherLabel = otherSignup.label;
  const today = new Date().toISOString().slice(0, 10);

  // D-064: when arriving from a payment, the email is already on the gym list (pending) -
  // check it right away and go straight to the password step.
  useEffect(() => {
    if (prefill?.email) void checkEmail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function checkEmail(e?: React.FormEvent<HTMLFormElement>) {
    if (e) e.preventDefault();
    if (busy) return;
    setError('');
    setInfo('');
    const normalized = normalizeEmail(email);
    setEmail(normalized);
    if (!isValidEmail(normalized)) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalized, kind }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        state?: string;
        actual_kind?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not check this email. Please try again.');
        return;
      }
      if (data.state === 'pending') {
        setStep('details');
        setInfo(
          kind === 'member'
            ? 'Email found on the gym list. Now enter the mobile number you gave the gym, your date of birth and a password.'
            : kind === 'trainer'
              ? 'Email found on the trainer list. Now set your date of birth and a password for your trainer login.'
              : 'Email found on the admin list. Now set your date of birth and a password.',
        );
      } else if (data.state === 'active') {
        setStep('login');
        setInfo('This email already has an account with a password - please log in instead.');
      } else if (data.state === 'removed') {
        setError('This account was removed by the gym. Ask the gym desk to restore it (possible within 30 days of removal).');
      } else if (data.state === 'wrong_kind') {
        const actual = (data.actual_kind === 'admin' || data.actual_kind === 'member' || data.actual_kind === 'trainer' ? data.actual_kind : null) as
          | SignupKind
          | null;
        const target = actual ? KIND_SIGNUP[actual] : defaultOther;
        setOtherSignup(target);
        const actualLabel = actual === 'admin' ? 'an admin' : actual === 'trainer' ? 'a trainer' : 'a member';
        setError(
          kind === 'admin'
            ? `This email is registered as ${actualLabel} account, not an admin. Use the ${target.label} instead.`
            : kind === 'trainer'
              ? `This email is registered as ${actualLabel} account, not a trainer. Use the ${target.label} instead.`
              : `This email is registered as ${actualLabel} account. Use the ${target.label} instead.`,
        );
      } else if (data.state === 'not_registered') {
        setError(
          kind === 'admin'
            ? 'This email is not on the admin list yet. Ask an existing admin to add your email first.'
            : kind === 'trainer'
              ? 'This email is not on the trainer list yet. Ask a gym admin to add your email as a trainer login first.'
              : 'This email is not registered yet. Ask the gym desk to add your email, then come back here.',
        );
      } else {
        setError('Could not check this email. Please try again.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function createAccount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setInfo('');
    const phoneDigits = phone.replace(/\D/g, '');
    const phone10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;
    if (kind === 'member' && !/^[6-9]\d{9}$/.test(phone10)) {
      setError('Enter the 10-digit mobile number you gave the gym.');
      return;
    }
    const dobErr = dobProblem(dob);
    if (dobErr) {
      setError(dobErr);
      return;
    }
    const pwErr = passwordProblem(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    if (password !== confirm) {
      setError('Password and confirm password do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, kind, date_of_birth: dob, password, phone: kind === 'member' ? phone10 : '' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; error?: string };
      if (!res.ok || !data.ok) {
        if (data.code === 'already_active') {
          setStep('login');
          setInfo('This email already has an account. Please log in instead.');
          return;
        }
        setError(data.error || 'Could not create your account. Please try again.');
        return;
      }

      // Account created — sign in with the new password.
      const supabase = getBrowserSupabase();
      if (!supabase) {
        setStep('login');
        setInfo('Account created. Sign in with your email and new password.');
        return;
      }
      const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError || !auth.session) {
        setStep('login');
        setInfo('Account created. Please log in with your email and new password.');
        return;
      }

      // Members and trainer-only accounts both open at /account (trainers see their trainer profile only).
      if (kind === 'member' || kind === 'trainer') {
        try {
          window.sessionStorage.setItem(MEMBER_TOKEN_KEY, auth.session.access_token);
        } catch {
          /* storage blocked */
        }
        notifyAuthChanged();
        router.push('/account');
        return;
      }

      // Admin: confirm the admin role, then persist the admin session like the login form does.
      const meRes = await fetch('/api/admin/me', { headers: { Authorization: `Bearer ${auth.session.access_token}` }, cache: 'no-store' });
      if (!meRes.ok) {
        setStep('login');
        setInfo('Account created. Please log in with your email and new password.');
        return;
      }
      writeRememberPreference(false);
      writeStoredAdminSession({
        access_token: auth.session.access_token,
        refresh_token: auth.session.refresh_token || '',
        expires_at: auth.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
        remember: false,
      });
      router.push('/admin');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card mx-auto max-w-md p-6 md:p-8">
      {kind === 'admin' ? <ShieldCheck size={28} className="text-volt" aria-hidden /> : null}
      {kind === 'trainer' ? <Dumbbell size={28} className="text-volt" aria-hidden /> : null}
      <p className="kicker mt-3">
        {kind === 'admin' ? 'Staff sign up' : kind === 'trainer' ? 'Trainer sign up' : 'Member sign up'}
      </p>
      <h2 className="display-italic mt-2 text-3xl text-paper">
        {kind === 'admin' ? 'Create admin password.' : kind === 'trainer' ? 'Create trainer login.' : 'Create member account.'}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {kind === 'admin'
          ? 'Only emails added by an existing admin can sign up. Start with your email — we check it against the admin list.'
          : kind === 'trainer'
            ? 'Only trainer emails added by a gym admin can sign up. Start with your email — we check it against the trainer list. A trainer login opens your trainer profile only; it does not give admin dashboard access.'
            : 'Only emails added by the gym can sign up. Start with your email — we check it against the gym’s member list.'}
      </p>

      {step === 'email' || step === 'login' ? (
        <form onSubmit={checkEmail} className="mt-5 space-y-4">
          <div>
            <label htmlFor="su-email" className="label">
              Email
            </label>
            <input
              id="su-email"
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
            <p className="mt-1.5 text-xs text-muted">Capital letters are converted to lowercase automatically.</p>
          </div>
          <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
            {busy ? 'Checking email…' : step === 'login' ? 'Check email again' : 'Verify email'}
          </button>
        </form>
      ) : (
        <form onSubmit={createAccount} className="mt-5 space-y-4">
          <div className="rounded-xl border border-line bg-ink/50 px-4 py-3 text-sm">
            <p className="text-xs uppercase tracking-wider text-muted">Email matched with gym list</p>
            <p className="mt-0.5 break-all font-semibold text-paper">{email}</p>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setError('');
                setInfo('');
                setPassword('');
                setConfirm('');
              }}
              className="mt-1 text-xs font-semibold text-volt underline underline-offset-2"
            >
              Use a different email
            </button>
          </div>
          {kind === 'member' ? (
            <div>
              <label htmlFor="su-phone" className="label">
                Mobile number registered with the gym
              </label>
              <input
                id="su-phone"
                type="tel"
                inputMode="numeric"
                required
                autoComplete="tel"
                className="field"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
              />
              <p className="mt-1.5 text-xs text-muted">
                Use the same mobile number you gave the gym. It must match our records and is used to link any guest purchases to your account.
              </p>
            </div>
          ) : null}
          <div>
            <label htmlFor="su-dob" className="label">
              Date of birth
            </label>
            <input id="su-dob" type="date" required max={today} autoComplete="bday" className="field" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
          <div>
            <label htmlFor="su-pw" className="label">
              Create password
            </label>
            <input
              id="su-pw"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
            <p className="mt-1.5 text-xs text-muted">Use at least 8 characters with one letter and one number.</p>
          </div>
          <div>
            <label htmlFor="su-cpw" className="label">
              Confirm password
            </label>
            <input
              id="su-cpw"
              type="password"
              required
              autoComplete="new-password"
              className="field"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Type the same password again"
            />
          </div>
          <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
            {busy ? 'Creating account…' : 'Create account'}
          </button>
        </form>
      )}

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {error}
          {error.includes('sign-up instead') ? (
            <>
              {' '}
              <Link href={otherSignupHref} className="font-semibold text-volt underline underline-offset-2">
                Go to {otherLabel}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {info ? (
        <div role="status" className="mt-4 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
          <p className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {info}
          </p>
          {step === 'login' ? (
            <Link href={loginHref} className="btn btn-volt mt-3 w-full py-2 text-sm">
              Go to login <ArrowRight size={15} aria-hidden />
            </Link>
          ) : null}
        </div>
      ) : null}

      <p className="mt-5 text-xs leading-relaxed text-muted">
        Already set your password?{' '}
        <Link href={loginHref} className="font-semibold text-volt underline underline-offset-2">
          Log in
        </Link>
        .
      </p>
      {kind === 'trainer' ? (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Not a trainer?{' '}
          <Link href="/account/signup" className="font-semibold text-volt underline underline-offset-2">
            Member sign-up
          </Link>{' '}
          or{' '}
          <Link href="/admin/signup" className="font-semibold text-volt underline underline-offset-2">
            admin sign-up
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
