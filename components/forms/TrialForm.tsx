'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, CalendarCheck, CheckCircle2, Loader2, MessageCircle, Phone } from 'lucide-react';
import { SITE, waLink } from '@/lib/site';
import { captureAttribution, firePixel, getAttribution, newEventId } from '@/lib/tracking-client';

type Status = { state: 'idle' } | { state: 'sending' } | { state: 'ok'; name: string; date: string; slot: string } | { state: 'error'; message: string };

const SLOT_LABELS: Record<string, string> = {
  early_morning: 'Early morning (6–8 AM)',
  morning: 'Morning (8–11 AM)',
  afternoon: 'Afternoon (11 AM–4 PM)',
  evening: 'Evening (4–9:30 PM)',
  any: 'Any time',
};

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function maxIso() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function TrialForm() {
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const [minDate, setMinDate] = useState('');
  const [maxDate, setMaxDate] = useState('');

  useEffect(() => {
    captureAttribution();
    setMinDate(todayIso());
    setMaxDate(maxIso());
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status.state === 'sending') return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const payload = {
      name: String(fd.get('name') || ''),
      phone: String(fd.get('phone') || ''),
      email: String(fd.get('email') || ''),
      goal: String(fd.get('goal') || ''),
      preferred_date: String(fd.get('preferred_date') || ''),
      preferred_slot: String(fd.get('preferred_slot') || ''),
      interest: String(fd.get('interest') || ''),
      source: 'trial',
      consent: fd.get('consent') === 'on',
      company: String(fd.get('company') || ''),
      ...getAttribution(),
    };
    setStatus({ state: 'sending' });
    try {
      const res = await fetch('/api/trials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; event_id?: string };
      if (!res.ok || !data.ok) {
        setStatus({ state: 'error', message: data.error || 'Could not send your trial request. Please call or WhatsApp the gym.' });
        return;
      }
      firePixel('Schedule', data.event_id || newEventId(), { content_name: 'trial' });
      setStatus({
        state: 'ok',
        name: payload.name.split(' ')[0] || 'there',
        date: payload.preferred_date,
        slot: SLOT_LABELS[payload.preferred_slot] || 'Any time',
      });
      form.reset();
    } catch {
      setStatus({ state: 'error', message: 'Network error. Please check your connection or call the gym.' });
    }
  }

  if (status.state === 'ok') {
    return (
      <div className="rounded-2xl border border-volt/35 bg-volt/5 p-6" role="status">
        <CheckCircle2 className="text-volt" size={28} aria-hidden />
        <h3 className="display-italic mt-3 text-2xl text-paper">Trial request received, {status.name}!</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          You asked for <span className="text-paper">{status.date || 'any day'}</span>,{' '}
          <span className="text-paper">{status.slot}</span>. This is a request — the gym team will contact you on your mobile
          to confirm availability and the exact slot. Free-trial availability is confirmed by the gym.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={waLink('Hi Club T3 GYM (Sector 4, Bokaro), I just requested a free trial through your website. Please confirm my slot.')}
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
            Book another slot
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
          <label htmlFor="trial-name" className="label">
            Your name
          </label>
          <input id="trial-name" name="name" type="text" required minLength={2} maxLength={80} autoComplete="name" className="field" placeholder="Full name" />
        </div>
        <div>
          <label htmlFor="trial-phone" className="label">
            Mobile number
          </label>
          <input id="trial-phone" name="phone" type="tel" inputMode="numeric" required autoComplete="tel" className="field" placeholder="10-digit mobile number" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="trial-date" className="label">
            Preferred date <span className="font-medium normal-case tracking-normal text-muted">(Mon–Sat)</span>
          </label>
          <input id="trial-date" name="preferred_date" type="date" min={minDate || undefined} max={maxDate || undefined} className="field" />
        </div>
        <div>
          <label htmlFor="trial-slot" className="label">
            Preferred time
          </label>
          <select id="trial-slot" name="preferred_slot" className="field" defaultValue="any">
            <option value="any">Any time</option>
            <option value="early_morning">Early morning (6–8 AM)</option>
            <option value="morning">Morning (8–11 AM)</option>
            <option value="afternoon">Afternoon (11 AM–4 PM)</option>
            <option value="evening">Evening (4–9:30 PM)</option>
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="trial-interest" className="label">
            Interested in
          </label>
          <select id="trial-interest" name="interest" className="field" defaultValue="General gym visit">
            <option>General gym visit</option>
            <option>Strength training</option>
            <option>Cardio</option>
            <option>Functional training</option>
            <option>Personal training</option>
            <option>Yoga</option>
          </select>
        </div>
        <div>
          <label htmlFor="trial-email" className="label">
            Email <span className="font-medium normal-case tracking-normal text-muted">(optional)</span>
          </label>
          <input id="trial-email" name="email" type="email" maxLength={120} autoComplete="email" className="field" placeholder="you@example.com" />
        </div>
      </div>
      <div>
        <label htmlFor="trial-goal" className="label">
          Your goal <span className="font-medium normal-case tracking-normal text-muted">(optional)</span>
        </label>
        <input id="trial-goal" name="goal" type="text" maxLength={160} className="field" placeholder="e.g. fat loss, strength, general fitness" />
      </div>
      <div className="hidden" aria-hidden="true">
        <label htmlFor="trial-company">Company</label>
        <input id="trial-company" name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <label className="flex items-start gap-3 text-xs leading-relaxed text-muted">
        <input name="consent" type="checkbox" required className="mt-0.5 h-4 w-4 shrink-0 accent-volt" />
        <span>
          I agree to be contacted by Club T3 GYM about this trial request and accept the{' '}
          <a href="/privacy" className="text-volt underline underline-offset-2">
            Privacy Policy
          </a>
          . I am 18+ or will be accompanied by a parent/guardian.
        </span>
      </label>
      {status.state === 'error' ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {status.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={sending} className="btn btn-volt min-w-[200px] disabled:opacity-70">
          {sending ? <Loader2 size={17} className="animate-spin" aria-hidden /> : <CalendarCheck size={17} aria-hidden />}
          {sending ? 'Sending request…' : 'Request free trial'} {!sending ? <ArrowRight size={17} aria-hidden /> : null}
        </button>
        <p className="text-xs text-muted">Free-trial slots are confirmed by the gym. No payment is collected here.</p>
      </div>
    </form>
  );
}
