'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, MessageCircle, Phone } from 'lucide-react';
import { SITE, waLink } from '@/lib/site';
import { captureAttribution, firePixel, getAttribution, newEventId } from '@/lib/tracking-client';

type Status = { state: 'idle' } | { state: 'sending' } | { state: 'ok'; name: string } | { state: 'error'; message: string };

export default function LeadForm({
  variant = 'join',
  source = 'join',
  submitLabel = 'Send enquiry',
  showGoal = true,
  dark = false,
}: {
  variant?: 'join' | 'enquiry';
  source?: string;
  submitLabel?: string;
  showGoal?: boolean;
  dark?: boolean;
}) {
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const [error, setError] = useState('');

  useEffect(() => {
    captureAttribution();
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status.state === 'sending') return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const payload = {
      name: String(fd.get('name') || ''),
      phone: String(fd.get('phone') || ''),
      goal: String(fd.get('goal') || ''),
      email: '',
      source,
      consent: fd.get('consent') === 'on',
      company: String(fd.get('company') || ''),
      ...getAttribution(),
    };
    setError('');
    setStatus({ state: 'sending' });
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; event_id?: string };
      if (!res.ok || !data.ok) {
        setStatus({ state: 'error', message: data.error || 'Could not send your enquiry. Please call or WhatsApp the gym.' });
        return;
      }
      firePixel('Lead', data.event_id || newEventId(), { content_name: source });
      setStatus({ state: 'ok', name: payload.name.split(' ')[0] || 'there' });
      form.reset();
    } catch {
      setStatus({ state: 'error', message: 'Network error. Please check your connection or call the gym.' });
    }
  }

  if (status.state === 'ok') {
    return (
      <div className="rounded-2xl border border-volt/35 bg-volt/5 p-6" role="status">
        <CheckCircle2 className="text-volt" size={28} aria-hidden />
        <h3 className="display-italic mt-3 text-2xl text-paper">Thanks, {status.name}! Your enquiry is with us.</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          The gym team will contact you on the number you shared, usually during gym hours (Mon–Sat, 6:00 AM–9:30 PM). For
          a faster reply, message on WhatsApp or call directly.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={waLink('Hi Club T3 GYM (Sector 4, Bokaro), I just sent an enquiry through your website. Please share membership details.')}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-volt px-4 py-2 text-sm"
          >
            <MessageCircle size={16} aria-hidden /> WhatsApp the gym
          </a>
          <a href={SITE.phoneTel} className="btn btn-ghost px-4 py-2 text-sm">
            <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
          </a>
          <button type="button" className="btn btn-ghost px-4 py-2 text-sm" onClick={() => setStatus({ state: 'idle' })}>
            Send another
          </button>
        </div>
      </div>
    );
  }

  const sending = status.state === 'sending';
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${source}-name`} className="label">
            Your name
          </label>
          <input id={`${source}-name`} name="name" type="text" required minLength={2} maxLength={80} autoComplete="name" className="field" placeholder="Full name" />
        </div>
        <div>
          <label htmlFor={`${source}-phone`} className="label">
            Mobile number
          </label>
          <input
            id={`${source}-phone`}
            name="phone"
            type="tel"
            inputMode="numeric"
            required
            autoComplete="tel"
            pattern="(\+?91[\s-]?)?[6-9][0-9]{9}"
            className="field"
            placeholder="10-digit mobile number"
          />
        </div>
      </div>
      {showGoal ? (
        <div>
          <label htmlFor={`${source}-goal`} className="label">
            Your goal <span className="font-medium normal-case tracking-normal text-muted">(optional)</span>
          </label>
          <input id={`${source}-goal`} name="goal" type="text" maxLength={160} className="field" placeholder="e.g. fat loss, strength, general fitness" />
        </div>
      ) : null}
      <div className="hidden" aria-hidden="true">
        <label htmlFor={`${source}-company`}>Company</label>
        <input id={`${source}-company`} name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <label className="flex items-start gap-3 text-xs leading-relaxed text-muted">
        <input name="consent" type="checkbox" required className="mt-0.5 h-4 w-4 shrink-0 accent-volt" />
        <span>
          I agree to be contacted by Club T3 GYM about my enquiry and accept the{' '}
          <a href="/privacy" className="text-volt underline underline-offset-2">
            Privacy Policy
          </a>
          . If I am under 18, my parent or guardian will accompany me.
        </span>
      </label>
      {status.state === 'error' ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {status.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={sending} className={`btn ${dark ? 'btn-volt' : 'btn-volt'} min-w-[180px] disabled:opacity-70`}>
          {sending ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
          {sending ? 'Sending…' : submitLabel} {!sending ? <ArrowRight size={17} aria-hidden /> : null}
        </button>
        <p className="text-xs text-muted">No online payment needed. The gym confirms everything with you.</p>
      </div>
    </form>
  );
}
