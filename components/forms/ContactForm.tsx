'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, MessageCircle, Phone } from 'lucide-react';
import { SITE, waLink } from '@/lib/site';

type Status = { state: 'idle' } | { state: 'sending' } | { state: 'ok'; name: string } | { state: 'error'; message: string };

const TOPICS = ['Membership plans', 'Free trial', 'Personal training', 'Yoga sessions', 'Feedback', 'Something else'];

export default function ContactForm() {
  const [status, setStatus] = useState<Status>({ state: 'idle' });

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status.state === 'sending') return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const payload = {
      name: String(fd.get('name') || ''),
      phone: String(fd.get('phone') || ''),
      email: String(fd.get('email') || ''),
      topic: String(fd.get('topic') || ''),
      message: String(fd.get('message') || ''),
      consent: fd.get('consent') === 'on',
      company: String(fd.get('company') || ''),
    };
    setStatus({ state: 'sending' });
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStatus({ state: 'error', message: data.error || 'Could not send your message. Please call or WhatsApp the gym.' });
        return;
      }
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
        <h3 className="display-italic mt-3 text-2xl text-paper">Message sent, {status.name}.</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          The gym team will get back to you on the number you shared. For anything urgent, call or WhatsApp directly.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={waLink('Hi Club T3 GYM (Sector 4, Bokaro), I just sent a message through your website.')}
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
          <label htmlFor="contact-name" className="label">
            Your name
          </label>
          <input id="contact-name" name="name" type="text" required minLength={2} maxLength={80} autoComplete="name" className="field" placeholder="Full name" />
        </div>
        <div>
          <label htmlFor="contact-phone" className="label">
            Mobile number
          </label>
          <input id="contact-phone" name="phone" type="tel" inputMode="numeric" required autoComplete="tel" className="field" placeholder="10-digit mobile number" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-topic" className="label">
            Topic
          </label>
          <select id="contact-topic" name="topic" className="field" defaultValue={TOPICS[0]}>
            {TOPICS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="contact-email" className="label">
            Email <span className="font-medium normal-case tracking-normal text-muted">(optional)</span>
          </label>
          <input id="contact-email" name="email" type="email" maxLength={120} autoComplete="email" className="field" placeholder="you@example.com" />
        </div>
      </div>
      <div>
        <label htmlFor="contact-message" className="label">
          Message
        </label>
        <textarea id="contact-message" name="message" required minLength={5} maxLength={1500} rows={4} className="field resize-y" placeholder="How can the gym help you?" />
      </div>
      <div className="hidden" aria-hidden="true">
        <label htmlFor="contact-company">Company</label>
        <input id="contact-company" name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <label className="flex items-start gap-3 text-xs leading-relaxed text-muted">
        <input name="consent" type="checkbox" required className="mt-0.5 h-4 w-4 shrink-0 accent-volt" />
        <span>
          I agree to be contacted by Club T3 GYM about this message and accept the{' '}
          <a href="/privacy" className="text-volt underline underline-offset-2">
            Privacy Policy
          </a>
          .
        </span>
      </label>
      {status.state === 'error' ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {status.message}
        </p>
      ) : null}
      <button type="submit" disabled={sending} className="btn btn-volt min-w-[190px] disabled:opacity-70">
        {sending ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
        {sending ? 'Sending…' : 'Send message'} {!sending ? <ArrowRight size={17} aria-hidden /> : null}
      </button>
    </form>
  );
}
