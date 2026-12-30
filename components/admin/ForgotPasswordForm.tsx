'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabase-browser';

export default function ForgotPasswordForm({ configured }: { configured: boolean }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError('Supabase auth is not configured on this deployment.');
      return;
    }
    setBusy(true);
    try {
      const redirectTo = `${window.location.origin}/admin/reset-password`;
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
      if (err) {
        if (err.status === 429) {
          setError('Too many reset emails requested. Please wait a few minutes and try again.');
          return;
        }
        if (/email_address_invalid/i.test(`${err.code || ''} ${err.message || ''}`)) {
          setError(
            'This address cannot receive reset emails (addresses ending in .local are not deliverable). Add a real-email admin account from the Admins tab, or ask a super admin to send a reset email to one.',
          );
          return;
        }
        // Do not reveal whether an account exists for this address.
        console.warn('[forgot-password]', err.message);
      }
      setSent(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8">
        <MailCheck size={28} className="text-volt" aria-hidden />
        <h2 className="display-italic mt-3 text-3xl text-paper">Check your inbox.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          If an admin account exists for <span className="font-semibold text-paper">{email.trim().toLowerCase()}</span>, a password reset link has been sent. The link opens the reset page and is valid for a short time — check the spam folder too.
        </p>
        <p className="mt-3 rounded-xl border border-line bg-ink/40 px-4 py-3 text-xs leading-relaxed text-muted">
          Reset emails are delivered by Supabase&apos;s default email service, so they only reach real inboxes. An admin login ending in <span className="font-mono text-paper/80">.local</span> cannot receive email — ask a super admin to add a real-email admin account (or send a Reset email to one) from the Admins tab.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => setSent(false)} className="btn btn-ghost px-4 py-2 text-sm">
            Use a different email
          </button>
          <Link href="/admin" className="btn btn-volt px-4 py-2 text-sm">
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card mx-auto max-w-md p-6 md:p-8">
      <p className="kicker">Admin password help</p>
      <h2 className="display-italic mt-2 text-3xl text-paper">Reset password.</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Enter the email address of your admin account. We&apos;ll send a reset link that lets you choose a new password. Every reset email comes from Supabase&apos;s default email service.
      </p>
      {!configured ? (
        <p className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          Supabase auth is not configured on this deployment, so reset emails cannot be sent.
        </p>
      ) : null}
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="fp-email" className="label">
            Admin email
          </label>
          <input
            id="fp-email"
            type="email"
            required
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="field lowercase"
            value={email}
            onChange={(e) => setEmail(e.target.value.toLowerCase())}
            placeholder="admin@example.com"
          />
        </div>
        {error ? (
          <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
          {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null} {busy ? 'Sending reset link…' : 'Send reset link'}
        </button>
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-volt underline underline-offset-2 hover:text-volt-2">
          <ArrowLeft size={14} aria-hidden /> Back to admin sign in
        </Link>
      </form>
    </div>
  );
}
