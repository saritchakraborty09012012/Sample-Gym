'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { formatINR } from '@/lib/site';

type Row = Record<string, any>;
const TOKEN_KEY = 't3_admin_token';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'leads', label: 'Leads' },
  { id: 'trials', label: 'Trials' },
  { id: 'enquiries', label: 'Enquiries' },
  { id: 'memberships', label: 'Members' },
  { id: 'payments', label: 'Payments' },
  { id: 'plans', label: 'Plans' },
  { id: 'offers', label: 'Offers' },
  { id: 'trainers', label: 'Trainers' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'audit', label: 'Audit' },
  { id: 'webhooks', label: 'Webhooks' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const LEAD_STATUSES = ['new', 'contacted', 'trial_booked', 'trial_attended', 'checkout_started', 'paid', 'active', 'expiring', 'renewed', 'lapsed', 'closed'];
const TRIAL_STATUSES = ['requested', 'confirmed', 'attended', 'cancelled'];
const TRIAL_FLAGS = ['none', 'requested', 'scheduled', 'attended', 'cancelled'];
const ENQUIRY_STATUSES = ['new', 'in_progress', 'resolved', 'closed'];

export default function AdminClient({ supabaseConfigured }: { supabaseConfigured: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [rowBusy, setRowBusy] = useState('');

  const authHeaders = useCallback((t: string | null = token) => ({ Authorization: `Bearer ${t || ''}` }), [token]);

  const load = useCallback(
    async (resource: string, t: string | null = token) => {
      if (!t) return;
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/admin/${resource}`, { headers: authHeaders(t), cache: 'no-store' });
        const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & Record<string, any>;
        if (!res.ok || !out.ok) {
          if (res.status === 401 || res.status === 403) {
            window.sessionStorage.removeItem(TOKEN_KEY);
            setToken(null);
            setData(null);
            setError('Admin access required. Please sign in with an admin account.');
            return;
          }
          setError(out.error || 'Could not load admin data.');
          return;
        }
        setData(out);
      } catch {
        setError('Network error while loading admin data.');
      } finally {
        setLoading(false);
      }
    },
    [authHeaders, token],
  );

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(TOKEN_KEY);
      if (saved) {
        setToken(saved);
        void load('overview', saved);
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (token) void load(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, token]);

  async function signIn(e: React.FormEvent<HTMLFormElement>) {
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
      const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError || !auth.session) {
        setError(authError?.message || 'Could not sign in.');
        return;
      }
      setPassword('');
      // Confirm the account actually has the admin role before showing anything.
      const check = await fetch('/api/admin/overview', { headers: { Authorization: `Bearer ${auth.session.access_token}` } });
      if (!check.ok) {
        setError('This account does not have admin access.');
        void supabase.auth.signOut();
        return;
      }
      window.sessionStorage.setItem(TOKEN_KEY, auth.session.access_token);
      setToken(auth.session.access_token);
      setTab('overview');
      await load('overview', auth.session.access_token);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    window.sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setData(null);
    setMsg('');
    try {
      void getBrowserSupabase()?.auth.signOut();
    } catch {
      /* noop */
    }
  }

  async function save(resource: string, body: Record<string, unknown>, successMsg = 'Saved.') {
    if (!token) return;
    setRowBusy(resource);
    setError('');
    setMsg('');
    try {
      const res = await fetch(`/api/admin/${resource}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(body),
      });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !out.ok) {
        setError(out.error || 'Could not save.');
        return;
      }
      setMsg(successMsg);
      await load(tab);
    } catch {
      setError('Network error while saving.');
    } finally {
      setRowBusy('');
    }
  }

  async function exportCsv(type: string) {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/export?type=${type}`, { headers: authHeaders() });
      if (!res.ok) {
        setError('Export failed.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `club-t3-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Export failed.');
    }
  }

  if (!token) {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8">
        <ShieldCheck size={28} className="text-volt" aria-hidden />
        <p className="kicker mt-3">Admin panel</p>
        <h2 className="display-italic mt-2 text-3xl text-paper">Staff sign in.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Use the admin account created for the gym. Every change is logged in the audit trail.
        </p>
        {!supabaseConfigured ? (
          <p className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            Supabase auth is not configured. Add the public Supabase URL and anon key to enable admin login.
          </p>
        ) : null}
        <form onSubmit={signIn} className="mt-5 space-y-4">
          <div>
            <label htmlFor="ad-email" className="label">
              Admin email
            </label>
            <input id="ad-email" type="email" required autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ad-pass" className="label">
              Password
            </label>
            <input id="ad-pass" type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null} {busy ? 'Signing in…' : 'Sign in to admin'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="scrollbar-none flex gap-1.5 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMsg('');
                setError('');
                setTab(t.id);
              }}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
                tab === t.id ? 'border-volt bg-volt text-ink' : 'border-line bg-ink/50 text-paper/80 hover:border-volt/50'
              }`}
            >
              {t.label} {t.id === 'overview' && data?.counts ? '' : ''}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => load(tab)} disabled={loading} className="btn btn-ghost px-4 py-2 text-sm">
            {loading ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RefreshCw size={15} aria-hidden />} Refresh
          </button>
          <button type="button" onClick={signOut} className="btn btn-ghost px-4 py-2 text-sm">
            <LogOut size={15} aria-hidden /> Sign out
          </button>
        </div>
      </div>

      {msg ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
          <CheckCircle2 size={16} className="text-volt" aria-hidden /> {msg}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {error}
        </p>
      ) : null}

      {loading && !data ? (
        <div className="card flex items-center gap-3 p-6 text-sm text-muted">
          <Loader2 size={17} className="animate-spin text-volt" aria-hidden /> Loading…
        </div>
      ) : null}

      {data && tab === 'overview' ? <Overview data={data} onExport={exportCsv} /> : null}
      {data && tab === 'leads' ? <Leads rows={data.rows || []} onSave={(b) => save('leads', b, 'Lead updated.')} busy={rowBusy === 'leads'} /> : null}
      {data && tab === 'trials' ? <Trials rows={data.rows || []} onSave={(b) => save('trials', b, 'Trial updated.')} busy={rowBusy === 'trials'} /> : null}
      {data && tab === 'enquiries' ? <Enquiries rows={data.rows || []} onSave={(b) => save('enquiries', b, 'Enquiry updated.')} busy={rowBusy === 'enquiries'} /> : null}
      {data && tab === 'memberships' ? <Memberships rows={data.rows || []} onAction={(b) => save('memberships', b, 'Membership updated.')} busy={rowBusy === 'memberships'} /> : null}
      {data && tab === 'payments' ? <PaymentsTable rows={data.rows || []} onExport={() => exportCsv('payments')} /> : null}
      {data && tab === 'plans' ? <Plans rows={data.rows || []} onSave={(b) => save('plans', b, 'Plan saved.')} busy={rowBusy === 'plans'} /> : null}
      {data && tab === 'offers' ? <Offers rows={data.rows || []} onSave={(b) => save('offers', b, 'Offer saved.')} busy={rowBusy === 'offers'} /> : null}
      {data && tab === 'trainers' ? <Trainers rows={data.rows || []} onSave={(b) => save('trainers', b, 'Trainer saved.')} busy={rowBusy === 'trainers'} /> : null}
      {data && tab === 'gallery' ? <Gallery rows={data.rows || []} onSave={(b) => save('gallery', b, 'Gallery saved.')} busy={rowBusy === 'gallery'} /> : null}
      {data && tab === 'audit' ? <SimpleTable rows={data.rows || []} cols={['created_at', 'actor_email', 'action', 'entity', 'entity_id', 'details']} /> : null}
      {data && tab === 'webhooks' ? <SimpleTable rows={data.rows || []} cols={['processed_at', 'provider', 'event_type', 'event_id']} /> : null}
    </div>
  );
}

/* ────────────────────────── small UI helpers ────────────────────────── */

const inputCls = 'field !py-2 !text-sm';
const thCls = 'whitespace-nowrap px-3 py-2 text-left text-[0.7rem] font-bold uppercase tracking-wider text-muted';
const tdCls = 'px-3 py-2.5 align-top text-sm text-paper/90';

function Panel({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 md:px-5">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-paper">{title}</h2>
        {right}
      </header>
      <div className="p-4 md:p-5">{children}</div>
    </section>
  );
}

function Overview({ data, onExport }: { data: any; onExport: (type: string) => void }) {
  const c = data.counts || {};
  const cards = [
    { label: 'Leads', value: c.leads ?? 0, sub: `${c.new_leads ?? 0} new` },
    { label: 'Trials', value: c.trials ?? 0, sub: `${c.requested_trials ?? 0} requested` },
    { label: 'Enquiries', value: c.enquiries ?? 0, sub: `${c.new_enquiries ?? 0} new` },
    { label: 'Active members', value: c.active_members_incl_expiring ?? c.active_members ?? 0, sub: `${c.expiring_soon ?? 0} expiring soon` },
    { label: 'Captured revenue', value: formatINR(c.revenue_inr ?? 0), sub: 'All time' },
  ];
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((k) => (
          <div key={k.label} className="card p-4">
            <p className="text-[0.7rem] font-bold uppercase tracking-wider text-muted">{k.label}</p>
            <p className="font-display mt-1 text-3xl font-bold text-paper">{k.value}</p>
            <p className="mt-1 text-xs text-volt">{k.sub}</p>
          </div>
        ))}
      </div>
      <Panel
        title="Export data (CSV)"
        right={
          <div className="flex flex-wrap gap-2">
            {['leads', 'trials', 'enquiries', 'memberships', 'payments'].map((t) => (
              <button key={t} type="button" onClick={() => onExport(t)} className="btn btn-ghost px-3 py-1.5 text-xs capitalize">
                <Download size={13} aria-hidden /> {t}
              </button>
            ))}
          </div>
        }
      >
        <p className="text-sm text-muted">
          Config: payments <span className="font-semibold text-paper">{data.config?.paymentsMode}</span> · database{' '}
          <span className="font-semibold text-paper">{data.config?.database ? 'connected' : 'not set'}</span> · Meta Pixel{' '}
          <span className="font-semibold text-paper">{data.config?.meta?.pixel ? 'configured' : 'off'}</span> · Meta CAPI{' '}
          <span className="font-semibold text-paper">{data.config?.meta?.capi ? 'configured' : 'off'}</span>
        </p>
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Recent leads">
          <SimpleTable
            rows={data.recent_leads || []}
            cols={['created_at', 'name', 'phone', 'source', 'status']}
            empty="No leads yet."
          />
        </Panel>
        <Panel title="Recent payments">
          <SimpleTable
            rows={data.recent_payments || []}
            cols={['created_at', 'member_name', 'amount_inr', 'status', 'gateway']}
            empty="No payments yet."
          />
        </Panel>
      </div>
    </div>
  );
}

function SimpleTable({ rows, cols, empty = 'Nothing here yet.' }: { rows: Row[]; cols: string[]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse">
        <thead className="border-b border-line">
          <tr>
            {cols.map((c) => (
              <th key={c} className={thCls}>
                {c.replace(/_/g, ' ')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i} className="border-b border-white/5 last:border-0">
              {cols.map((c) => (
                <td key={c} className={`${tdCls} break-words`}>
                  {r[c] === null || r[c] === undefined
                    ? '—'
                    : typeof r[c] === 'object'
                      ? JSON.stringify(r[c])
                      : String(r[c]).slice(0, 160)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Leads({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  return (
    <Panel title={`Leads (${rows.length})`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px]">
          <thead className="border-b border-line">
            <tr>
              {['When', 'Name / phone', 'Goal', 'Source / UTM', 'Status', 'Trial', 'Notes', ''].map((h) => (
                <th key={h} className={thCls}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <LeadRow key={r.id} r={r} onSave={onSave} busy={busy} />
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length ? <p className="text-sm text-muted">No leads yet.</p> : null}
    </Panel>
  );
}

function LeadRow({ r, onSave, busy }: { r: Row; onSave: (b: Row) => void; busy: boolean }) {
  const [status, setStatus] = useState(r.status || 'new');
  const [trial, setTrial] = useState(r.trial_status || 'none');
  const [notes, setNotes] = useState(r.notes || '');
  return (
    <tr className="border-b border-white/5 align-top last:border-0">
      <td className={`${tdCls} whitespace-nowrap text-xs text-muted`}>{String(r.created_at || '').slice(0, 16).replace('T', ' ')}</td>
      <td className={tdCls}>
        <span className="font-semibold text-paper">{r.name}</span>
        <br />
        <a href={`tel:${r.phone}`} className="text-volt underline underline-offset-2">
          {r.phone}
        </a>
        {r.email ? <div className="text-xs text-muted">{r.email}</div> : null}
      </td>
      <td className={`${tdCls} max-w-[160px] text-xs`}>{r.goal || '—'}</td>
      <td className={`${tdCls} text-xs text-muted`}>
        {r.source}
        {r.utm_source ? <div>utm: {r.utm_source}{r.utm_campaign ? ` / ${r.utm_campaign}` : ''}</div> : null}
        {r.fbclid ? <div>fbclid: {String(r.fbclid).slice(0, 10)}…</div> : null}
      </td>
      <td className={tdCls}>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls} aria-label="Lead status">
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </td>
      <td className={tdCls}>
        <select value={trial} onChange={(e) => setTrial(e.target.value)} className={inputCls} aria-label="Trial status">
          {TRIAL_FLAGS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </td>
      <td className={tdCls}>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} min-w-[140px]`} placeholder="Notes" aria-label="Lead notes" />
      </td>
      <td className={tdCls}>
        <button type="button" disabled={busy} onClick={() => onSave({ id: r.id, status, trial_status: trial, notes })} className="btn btn-volt px-3 py-1.5 text-xs disabled:opacity-60">
          Save
        </button>
      </td>
    </tr>
  );
}

function Trials({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  return (
    <Panel title={`Trial requests (${rows.length})`}>
      <div className="grid gap-3">
        {rows.map((r) => (
          <TrialRow key={r.id} r={r} onSave={onSave} busy={busy} />
        ))}
        {!rows.length ? <p className="text-sm text-muted">No trial requests yet.</p> : null}
      </div>
    </Panel>
  );
}

function TrialRow({ r, onSave, busy }: { r: Row; onSave: (b: Row) => void; busy: boolean }) {
  const [status, setStatus] = useState(r.status || 'requested');
  const [notes, setNotes] = useState(r.notes || '');
  return (
    <div className="rounded-2xl border border-line bg-ink/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-sm">
          <p className="font-semibold text-paper">
            {r.name} ·{' '}
            <a href={`tel:${r.phone}`} className="text-volt underline underline-offset-2">
              {r.phone}
            </a>
          </p>
          <p className="mt-1 text-xs text-muted">
            {r.preferred_date || 'Any day'} · {r.preferred_slot || 'any'} · {r.interest || 'general'} · requested{' '}
            {String(r.created_at || '').slice(0, 16).replace('T', ' ')}
            {r.email ? ` · ${r.email}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls} aria-label="Trial status">
            {TRIAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} w-44`} placeholder="Notes" aria-label="Trial notes" />
          <button type="button" disabled={busy} onClick={() => onSave({ id: r.id, status, notes })} className="btn btn-volt px-3 py-1.5 text-xs disabled:opacity-60">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function Enquiries({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  return (
    <Panel title={`Enquiries (${rows.length})`}>
      <div className="grid gap-3">
        {rows.map((r) => (
          <EnquiryRow key={r.id} r={r} onSave={onSave} busy={busy} />
        ))}
        {!rows.length ? <p className="text-sm text-muted">No enquiries yet.</p> : null}
      </div>
    </Panel>
  );
}

function EnquiryRow({ r, onSave, busy }: { r: Row; onSave: (b: Row) => void; busy: boolean }) {
  const [status, setStatus] = useState(r.status || 'new');
  return (
    <div className="rounded-2xl border border-line bg-ink/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl text-sm">
          <p className="font-semibold text-paper">
            {r.name} ·{' '}
            <a href={`tel:${r.phone}`} className="text-volt underline underline-offset-2">
              {r.phone}
            </a>
            {r.email ? <span className="font-normal text-muted"> · {r.email}</span> : null}
          </p>
          <p className="mt-1 text-xs text-muted">
            {r.topic || 'General'} · {String(r.created_at || '').slice(0, 16).replace('T', ' ')}
          </p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-paper/85">{r.message}</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls} aria-label="Enquiry status">
            {ENQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button type="button" disabled={busy} onClick={() => onSave({ id: r.id, status })} className="btn btn-volt px-3 py-1.5 text-xs disabled:opacity-60">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function Memberships({ rows, onAction, busy }: { rows: Row[]; onAction: (b: Row) => void; busy: boolean }) {
  return (
    <Panel title={`Memberships (${rows.length})`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px]">
          <thead className="border-b border-line">
            <tr>
              {['Member', 'Plan', 'Status', 'Start', 'Expiry', 'Paid', 'Auto-renew', 'Last payment', 'Actions'].map((h) => (
                <th key={h} className={thCls}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-white/5 align-top last:border-0">
                <td className={tdCls}>
                  <span className="font-semibold text-paper">{r.member_name}</span>
                  <br />
                  <a href={`tel:${r.member_phone}`} className="text-xs text-volt underline underline-offset-2">
                    {r.member_phone}
                  </a>
                  {r.member_email ? <div className="text-xs text-muted">{r.member_email}</div> : null}
                </td>
                <td className={tdCls}>{r.plan_name || '—'}</td>
                <td className={tdCls}>
                  <span className="capitalize">{String(r.status).replace(/_/g, ' ')}</span>
                </td>
                <td className={`${tdCls} text-xs text-muted`}>{r.start_date || '—'}</td>
                <td className={`${tdCls} text-xs text-muted`}>{r.expiry_date || '—'}</td>
                <td className={tdCls}>{r.price_paid_inr !== null ? formatINR(r.price_paid_inr) : '—'}</td>
                <td className={`${tdCls} text-xs`}>{r.auto_renew ? 'Yes' : 'No'}</td>
                <td className={`${tdCls} text-xs text-muted`}>{r.last_payment_status || '—'}</td>
                <td className={tdCls}>
                  <div className="flex flex-wrap gap-1.5">
                    {r.status !== 'active' ? (
                      <button type="button" disabled={busy} onClick={() => onAction({ id: r.id, action: 'activate' })} className="btn btn-ghost px-2.5 py-1 text-xs disabled:opacity-60">
                        Activate
                      </button>
                    ) : null}
                    {r.status === 'active' ? (
                      <button type="button" disabled={busy} onClick={() => onAction({ id: r.id, action: 'mark_expiring' })} className="btn btn-ghost px-2.5 py-1 text-xs disabled:opacity-60">
                        Expiring
                      </button>
                    ) : null}
                    {!['expired', 'refunded', 'cancelled'].includes(String(r.status)) ? (
                      <>
                        <button type="button" disabled={busy} onClick={() => onAction({ id: r.id, action: 'expire' })} className="btn btn-ghost px-2.5 py-1 text-xs disabled:opacity-60">
                          Expire
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => window.confirm('Cancel this membership?') && onAction({ id: r.id, action: 'cancel' })}
                          className="btn btn-ghost px-2.5 py-1 text-xs disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const notes = window.prompt('Refund note (optional)') ?? '';
                        if (window.confirm('Mark this membership refunded and refund the captured payment where applicable?')) {
                          onAction({ id: r.id, action: 'refund', notes });
                        }
                      }}
                      className="btn btn-orange px-2.5 py-1 text-xs disabled:opacity-60"
                    >
                      Refund
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length ? <p className="text-sm text-muted">No memberships yet.</p> : null}
    </Panel>
  );
}

function PaymentsTable({ rows, onExport }: { rows: Row[]; onExport: () => void }) {
  return (
    <Panel
      title={`Payments (${rows.length})`}
      right={
        <button type="button" onClick={onExport} className="btn btn-ghost px-3 py-1.5 text-xs">
          <Download size={13} aria-hidden /> Export CSV
        </button>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="border-b border-line">
            <tr>
              {['When', 'Member', 'Plan', 'Amount', 'Status', 'Gateway', 'Order / payment', 'Refund', 'Failure'].map((h) => (
                <th key={h} className={thCls}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-white/5 align-top last:border-0">
                <td className={`${tdCls} whitespace-nowrap text-xs text-muted`}>{String(r.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                <td className={tdCls}>
                  {r.member_name || '—'}
                  {r.member_phone ? <div className="text-xs text-muted">{r.member_phone}</div> : null}
                </td>
                <td className={tdCls}>{r.plan_name || '—'}</td>
                <td className={`${tdCls} font-semibold`}>{formatINR(r.amount_inr)}</td>
                <td className={tdCls}>
                  <span className="capitalize">{String(r.status).replace(/_/g, ' ')}</span>
                </td>
                <td className={`${tdCls} text-xs`}>{r.gateway}{r.method ? ` · ${r.method}` : ''}</td>
                <td className={`${tdCls} break-all font-mono text-[0.68rem] text-muted`}>
                  {r.razorpay_order_id || '—'}
                  <br />
                  {r.razorpay_payment_id || ''}
                </td>
                <td className={`${tdCls} break-all font-mono text-[0.68rem] text-muted`}>{r.refund_id || '—'}</td>
                <td className={`${tdCls} text-xs text-orange`}>{r.failure_reason || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length ? <p className="text-sm text-muted">No payments yet.</p> : null}
    </Panel>
  );
}

function Plans({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  return (
    <div className="grid gap-3">
      {rows.map((p) => (
        <PlanEditor key={p.id} p={p} onSave={onSave} busy={busy} />
      ))}
      {!rows.length ? <p className="text-sm text-muted">No plans found.</p> : null}
    </div>
  );
}

function PlanEditor({ p, onSave, busy }: { p: Row; onSave: (b: Row) => void; busy: boolean }) {
  const [name, setName] = useState(p.name || '');
  const [description, setDescription] = useState(p.description || '');
  const [duration, setDuration] = useState(p.duration_months === null || p.duration_months === undefined ? '' : String(p.duration_months));
  const [price, setPrice] = useState(p.price_inr === null || p.price_inr === undefined ? '' : String(p.price_inr));
  const [joining, setJoining] = useState(p.joining_fee_inr === null || p.joining_fee_inr === undefined ? '' : String(p.joining_fee_inr));
  const [seats, setSeats] = useState(p.seats_total === null || p.seats_total === undefined ? '' : String(p.seats_total));
  const [features, setFeatures] = useState(Array.isArray(p.features) ? p.features.join('\n') : '');
  const [pt, setPt] = useState(Boolean(p.pt_included));
  const [autoRenew, setAutoRenew] = useState(Boolean(p.auto_renew));
  const [terms, setTerms] = useState(p.terms_status || 'TERMS_PENDING');
  const [active, setActive] = useState(Boolean(p.active));
  const published = active && terms === 'VERIFIED';

  return (
    <section className="card p-4 md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-paper">{p.name}</h2>
          <p className="font-mono text-xs text-muted">
            slug: {p.slug} · {published ? <span className="text-volt">PUBLIC</span> : <span className="text-orange">HIDDEN from public</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-line px-2.5 py-1 text-muted">{p.seats_sold} sold</span>
        </div>
      </header>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label">Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="label">Duration (months)</label>
          <input type="number" min={1} max={60} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} placeholder="blank = hidden" />
        </div>
        <div>
          <label className="label">Price (INR)</label>
          <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} placeholder="blank = not priced" />
        </div>
        <div>
          <label className="label">Joining fee (INR)</label>
          <input type="number" min={0} value={joining} onChange={(e) => setJoining(e.target.value)} className={inputCls} placeholder="optional" />
        </div>
        <div>
          <label className="label">Seats total</label>
          <input type="number" min={0} value={seats} onChange={(e) => setSeats(e.target.value)} className={inputCls} placeholder="blank = no limit shown" />
        </div>
        <div>
          <label className="label">Terms status</label>
          <select value={terms} onChange={(e) => setTerms(e.target.value)} className={inputCls}>
            <option value="TERMS_PENDING">TERMS_PENDING (hidden)</option>
            <option value="VERIFIED">VERIFIED (confirmed by gym)</option>
          </select>
        </div>
        <div className="md:col-span-2 lg:col-span-4">
          <label className="label">Features (one per line)</label>
          <textarea value={features} onChange={(e) => setFeatures(e.target.value)} rows={2} className={`${inputCls} resize-y`} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
        <label className="inline-flex items-center gap-2 text-paper/85">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-volt" /> Active
        </label>
        <label className="inline-flex items-center gap-2 text-paper/85">
          <input type="checkbox" checked={pt} onChange={(e) => setPt(e.target.checked)} className="h-4 w-4 accent-volt" /> PT included
        </label>
        <label className="inline-flex items-center gap-2 text-paper/85">
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="h-4 w-4 accent-volt" /> Auto-renew
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onSave({
              slug: p.slug,
              name,
              description,
              duration_months: duration === '' ? null : Number(duration),
              price_inr: price === '' ? null : Number(price),
              joining_fee_inr: joining === '' ? null : Number(joining),
              seats_total: seats === '' ? null : Number(seats),
              features: features.split('\n').map((s) => s.trim()).filter(Boolean),
              pt_included: pt,
              auto_renew: autoRenew,
              terms_status: terms,
              active,
            })
          }
          className="btn btn-volt ml-auto px-4 py-2 text-sm disabled:opacity-60"
        >
          Save plan
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">
        A plan is only visible and purchasable publicly when it is Active, the terms are VERIFIED, and a confirmed price and
        duration are set.
      </p>
    </section>
  );
}

function Offers({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  return (
    <div className="grid gap-3">
      {rows.map((o) => (
        <OfferEditor key={o.id} o={o} onSave={onSave} busy={busy} />
      ))}
      {!rows.length ? <p className="text-sm text-muted">No offers found.</p> : null}
    </div>
  );
}

function OfferEditor({ o, onSave, busy }: { o: Row; onSave: (b: Row) => void; busy: boolean }) {
  const [title, setTitle] = useState(o.title || '');
  const [description, setDescription] = useState(o.description || '');
  const [price, setPrice] = useState(o.price_inr === null || o.price_inr === undefined ? '' : String(o.price_inr));
  const [duration, setDuration] = useState(o.duration_months === null || o.duration_months === undefined ? '' : String(o.duration_months));
  const [inclusions, setInclusions] = useState(Array.isArray(o.inclusions) ? o.inclusions.join('\n') : '');
  const [notes, setNotes] = useState(o.terms_notes || '');
  const [validFrom, setValidFrom] = useState(o.valid_from || '');
  const [validTo, setValidTo] = useState(o.valid_to || '');
  const [terms, setTerms] = useState(o.terms_status || 'TERMS_PENDING');
  const [active, setActive] = useState(Boolean(o.active));
  return (
    <section className="card p-4 md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-paper">{o.title}</h2>
        <span className={`text-xs font-bold uppercase tracking-wider ${active && terms === 'VERIFIED' ? 'text-volt' : 'text-orange'}`}>
          {active && terms === 'VERIFIED' ? 'PUBLIC' : 'HIDDEN from public'}
        </span>
      </header>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <div className="md:col-span-2">
          <label className="label">Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="label">Price (INR)</label>
          <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="label">Duration (months)</label>
          <input type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="label">Valid from</label>
          <input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="label">Valid to</label>
          <input type="date" value={validTo} onChange={(e) => setValidTo(e.target.value)} className={inputCls} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Inclusions (one per line)</label>
          <textarea rows={2} value={inclusions} onChange={(e) => setInclusions(e.target.value)} className={`${inputCls} resize-y`} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Terms notes</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} resize-y`} />
        </div>
        <div>
          <label className="label">Terms status</label>
          <select value={terms} onChange={(e) => setTerms(e.target.value)} className={inputCls}>
            <option value="TERMS_PENDING">TERMS_PENDING (hidden)</option>
            <option value="VERIFIED">VERIFIED</option>
          </select>
        </div>
        <div className="flex items-end">
          <label className="inline-flex items-center gap-2 pb-2 text-sm text-paper/85">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-volt" /> Active
          </label>
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onSave({
              id: o.id,
              title,
              description,
              price_inr: price === '' ? null : Number(price),
              duration_months: duration === '' ? null : Number(duration),
              inclusions: inclusions.split('\n').map((s) => s.trim()).filter(Boolean),
              terms_notes: notes,
              valid_from: validFrom || null,
              valid_to: validTo || null,
              terms_status: terms,
              active,
            })
          }
          className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
        >
          Save offer
        </button>
      </div>
    </section>
  );
}

const EMPTY_TRAINER = { id: '', name: '', role_title: '', specializations: '', bio: '', photo_url: '', verified: false, active: false, sort_order: 0 };

function Trainers({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  const [form, setForm] = useState({ ...EMPTY_TRAINER });
  const edit = (r: Row) =>
    setForm({
      id: r.id,
      name: r.name || '',
      role_title: r.role_title || '',
      specializations: Array.isArray(r.specializations) ? r.specializations.join(', ') : '',
      bio: r.bio || '',
      photo_url: r.photo_url || '',
      verified: Boolean(r.verified),
      active: Boolean(r.active),
      sort_order: r.sort_order ?? 0,
    });
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <Panel title={`Trainers (${rows.length})`}>
        <div className="grid gap-2.5">
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => edit(r)} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-ink/40 p-3.5 text-left transition-colors hover:border-volt/50">
              <span>
                <span className="block font-semibold text-paper">{r.name}</span>
                <span className="block text-xs text-muted">{r.role_title || 'No role title'}</span>
              </span>
              <span className={`text-[0.65rem] font-bold uppercase tracking-wider ${r.active && r.verified ? 'text-volt' : 'text-orange'}`}>
                {r.active && r.verified ? 'Public' : 'Hidden'}
              </span>
            </button>
          ))}
          {!rows.length ? <p className="text-sm text-muted">No trainer profiles yet. Public pages stay hidden until a verified, active profile exists.</p> : null}
        </div>
      </Panel>
      <Panel title={form.id ? 'Edit trainer' : 'Add trainer'}>
        <div className="grid gap-3">
          <div>
            <label className="label">Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="label">Role title</label>
            <input value={form.role_title} onChange={(e) => setForm({ ...form, role_title: e.target.value })} className={inputCls} placeholder="e.g. Strength Coach" />
          </div>
          <div>
            <label className="label">Specializations (comma separated)</label>
            <input value={form.specializations} onChange={(e) => setForm({ ...form, specializations: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="label">Bio (verified facts only)</label>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={`${inputCls} resize-y`} />
          </div>
          <div>
            <label className="label">Photo URL</label>
            <input value={form.photo_url} onChange={(e) => setForm({ ...form, photo_url: e.target.value })} className={inputCls} placeholder="/images/trainers/..." />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="inline-flex items-center gap-2 text-paper/85">
              <input type="checkbox" checked={form.verified} onChange={(e) => setForm({ ...form, verified: e.target.checked })} className="h-4 w-4 accent-volt" /> Verified by gym
            </label>
            <label className="inline-flex items-center gap-2 text-paper/85">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-volt" /> Active
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onSave({
                  id: form.id || undefined,
                  name: form.name,
                  role_title: form.role_title,
                  specializations: form.specializations.split(',').map((s) => s.trim()).filter(Boolean),
                  bio: form.bio,
                  photo_url: form.photo_url,
                  verified: form.verified,
                  active: form.active,
                  sort_order: Number(form.sort_order) || 0,
                })
              }
              className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
            >
              {form.id ? 'Save trainer' : <><Plus size={15} aria-hidden /> Add trainer</>}
            </button>
            {form.id ? (
              <button type="button" onClick={() => setForm({ ...EMPTY_TRAINER })} className="btn btn-ghost px-4 py-2 text-sm">
                New
              </button>
            ) : null}
          </div>
        </div>
      </Panel>
    </div>
  );
}

const EMPTY_GALLERY = { id: '', title: '', alt_text: '', image_url: '', category: '', credit: '', approved: true, sort_order: 0 };

function Gallery({ rows, onSave, busy }: { rows: Row[]; onSave: (b: Row) => void; busy: boolean }) {
  const [form, setForm] = useState({ ...EMPTY_GALLERY });
  const edit = (r: Row) =>
    setForm({
      id: r.id,
      title: r.title || '',
      alt_text: r.alt_text || '',
      image_url: r.image_url || '',
      category: r.category || '',
      credit: r.credit || '',
      approved: Boolean(r.approved),
      sort_order: r.sort_order ?? 0,
    });
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <Panel title={`Gallery media (${rows.length})`}>
        <div className="grid gap-2.5">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-ink/40 p-3">
              <img src={r.image_url} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />
              <button type="button" onClick={() => edit(r)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-semibold text-paper">{r.title}</span>
                <span className="block truncate text-xs text-muted">
                  {r.category || '—'} · #{r.sort_order} · {r.approved ? <span className="text-volt">approved</span> : 'hidden'}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => window.confirm('Delete this gallery item?') && onSave({ action: 'delete', id: r.id })}
                className="rounded-full border border-line p-2 text-muted transition-colors hover:border-orange/60 hover:text-orange"
                aria-label={`Delete ${r.title}`}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={form.id ? 'Edit image' : 'Add image'}>
        <div className="grid gap-3">
          <div>
            <label className="label">Title</label>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="label">Image URL</label>
            <input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} className={inputCls} placeholder="/images/gallery/..." />
          </div>
          <div>
            <label className="label">Alt text (describe the image)</label>
            <textarea rows={2} value={form.alt_text} onChange={(e) => setForm({ ...form, alt_text: e.target.value })} className={`${inputCls} resize-y`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="label">Sort order</label>
              <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 0 })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="label">Credit</label>
            <input value={form.credit} onChange={(e) => setForm({ ...form, credit: e.target.value })} className={inputCls} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-paper/85">
            <input type="checkbox" checked={form.approved} onChange={(e) => setForm({ ...form, approved: e.target.checked })} className="h-4 w-4 accent-volt" /> Approved (visible on site)
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !form.title || !form.alt_text || !form.image_url}
              onClick={() =>
                onSave({
                  id: form.id || undefined,
                  title: form.title,
                  alt_text: form.alt_text,
                  image_url: form.image_url,
                  category: form.category,
                  credit: form.credit,
                  approved: form.approved,
                  sort_order: Number(form.sort_order) || 0,
                })
              }
              className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
            >
              {form.id ? 'Save image' : <><Plus size={15} aria-hidden /> Add image</>}
            </button>
            {form.id ? (
              <button type="button" onClick={() => setForm({ ...EMPTY_GALLERY })} className="btn btn-ghost px-4 py-2 text-sm">
                New
              </button>
            ) : null}
          </div>
        </div>
      </Panel>
    </div>
  );
}
