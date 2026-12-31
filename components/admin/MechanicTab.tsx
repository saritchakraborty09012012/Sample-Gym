'use client';

import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  History,
  Loader2,
  MessageCircle,
  Play,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  MechanicDashboardResponse,
  MechanicFinding,
  MechanicFindingStatus,
  MechanicRun,
  MechanicRunStatus,
} from '@/lib/mechanic/types';

function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

const RUN_STYLE: Record<MechanicRunStatus, { label: string; cls: string }> = {
  healthy: { label: 'All healthy', cls: 'border-volt/50 bg-volt/10 text-volt' },
  fixed: { label: 'Fixed automatically', cls: 'border-sky-400/50 bg-sky-400/10 text-sky-300' },
  attention: { label: 'Needs attention', cls: 'border-orange/55 bg-orange/10 text-orange' },
  failed: { label: 'Check failed', cls: 'border-red-500/55 bg-red-500/10 text-red-300' },
};

const FINDING_STYLE: Record<MechanicFindingStatus, { label: string; cls: string }> = {
  ok: { label: 'Healthy', cls: 'border-volt/45 bg-volt/10 text-volt' },
  fixed: { label: 'Fixed', cls: 'border-sky-400/45 bg-sky-400/10 text-sky-300' },
  unresolved: { label: 'Needs attention', cls: 'border-orange/50 bg-orange/10 text-orange' },
};

const SEVERITY_TAG: Record<string, string> = {
  critical: 'Critical',
  warning: 'Warning',
  info: 'Info',
};

function FindingIcon({ status }: { status: MechanicFindingStatus }) {
  if (status === 'ok') return <CheckCircle2 size={17} className="shrink-0 text-volt" aria-hidden />;
  if (status === 'fixed') return <Wrench size={17} className="shrink-0 text-sky-300" aria-hidden />;
  return <AlertTriangle size={17} className="shrink-0 text-orange" aria-hidden />;
}

function FindingItem({ finding, defaultOpen }: { finding: MechanicFinding; defaultOpen: boolean }) {
  const style = FINDING_STYLE[finding.status] || FINDING_STYLE.unresolved;
  const details = finding.details && typeof finding.details === 'object' ? finding.details : null;
  const detailKeys = details ? Object.keys(details) : [];
  return (
    <details open={defaultOpen} className="group rounded-xl border border-line bg-ink/45">
      <summary className="flex cursor-pointer list-none flex-wrap items-start gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="mt-0.5">
          <FindingIcon status={finding.status} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-line px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-muted">
              {finding.category}
            </span>
            <span className={`rounded-full border px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider ${style.cls}`}>
              {style.label}
            </span>
            {finding.status !== 'ok' ? (
              <span className="rounded-full border border-line px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-muted">
                {SEVERITY_TAG[finding.severity] || finding.severity}
              </span>
            ) : null}
          </span>
          <span className="mt-1.5 block text-sm font-bold text-paper">{finding.title}</span>
          <span className="mt-1 block text-sm leading-relaxed text-muted">{finding.summary}</span>
        </span>
        <ChevronDown
          size={16}
          className="mt-1 shrink-0 text-muted transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-2.5 border-t border-line px-4 py-3 text-sm">
        <div>
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-muted">What it means</p>
          <p className="mt-0.5 leading-relaxed text-paper/90">{finding.impact || 'No impact.'}</p>
        </div>
        <div>
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-muted">What Mechanic did</p>
          <p className="mt-0.5 leading-relaxed text-paper/90">{finding.action_taken || 'No action taken.'}</p>
        </div>
        {detailKeys.length ? (
          <details className="rounded-lg border border-line/80 bg-ink-2/70">
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-muted [&::-webkit-details-marker]:hidden">
              Technical result details ({detailKeys.length})
            </summary>
            <dl className="grid gap-1.5 border-t border-line/80 px-3 py-2.5 text-xs">
              {detailKeys.map((key) => {
                const value = details ? details[key] : null;
                const text = typeof value === 'string' ? value : JSON.stringify(value);
                return (
                  <div key={key} className="grid gap-0.5 sm:grid-cols-[minmax(0,170px)_1fr] sm:gap-2">
                    <dt className="font-semibold text-muted">{key.replace(/_/g, ' ')}</dt>
                    <dd className="break-words text-paper/80">{text}</dd>
                  </div>
                );
              })}
            </dl>
          </details>
        ) : null}
      </div>
    </details>
  );
}

export default function MechanicTab({
  data,
  token,
  onUpdated,
}: {
  data: MechanicDashboardResponse;
  token: string;
  onUpdated?: (dashboard: MechanicDashboardResponse, message: string) => void;
}) {
  const [local, setLocal] = useState<MechanicDashboardResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  // Prefer the freshest payload returned by a manual run over the one passed from the parent.
  const view = local ?? data;
  const latest = view.latest;
  const run = latest?.run ?? null;
  const findings = latest?.findings ?? [];
  const runStyle = run ? RUN_STYLE[run.status] || RUN_STYLE.attention : null;

  async function runCheck() {
    if (running) return;
    setRunning(true);
    setError('');
    setNote('');
    try {
      const res = await fetch('/api/admin/mechanic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'run' }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        run?: MechanicRun;
        dashboard?: MechanicDashboardResponse;
      };
      if (!res.ok || !out.ok) {
        setError(out.error || 'Mechanic could not finish the check. Please try again.');
        return;
      }
      const next = out.dashboard ?? (await reload());
      if (next) {
        setLocal(next);
        const r = out.run ?? next.latest?.run;
        const msg = r
          ? r.status === 'healthy'
            ? 'System check complete — all systems healthy.'
            : r.status === 'fixed'
              ? `System check complete — ${r.fixed_count} issue${r.fixed_count === 1 ? '' : 's'} fixed automatically.`
              : r.status === 'failed'
                ? 'System check failed. See the details below.'
                : `System check complete — ${r.unresolved_count} item${r.unresolved_count === 1 ? '' : 's'} need your attention.`
          : 'System check complete.';
        setNote(msg);
        onUpdated?.(next, msg);
      }
    } catch {
      setError('Network error while running the system check. Please try again.');
    } finally {
      setRunning(false);
    }
  }

  async function reload(): Promise<MechanicDashboardResponse | null> {
    try {
      const res = await fetch('/api/admin/mechanic', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const out = (await res.json().catch(() => ({}))) as MechanicDashboardResponse & { error?: string };
      if (!res.ok || !out.ok) return null;
      return out;
    } catch {
      return null;
    }
  }

  return (
    <div className="space-y-5" data-guide-id="admin-mechanic-panel">
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-4 py-4 md:px-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-volt/40 bg-volt/10 text-volt">
              <Activity size={18} aria-hidden />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-wide text-paper">Mechanic Agent</h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
                Checks payments, authentication, memberships, content and site configuration — every day and whenever you run it.
                Safe fixes are applied automatically; anything else is explained below in plain language.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-guide-id="admin-mechanic-run"
            onClick={() => void runCheck()}
            disabled={running}
            className="btn btn-volt px-4 py-2 text-sm disabled:opacity-70"
          >
            {running ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Play size={15} aria-hidden />}
            {running ? 'Running check…' : 'Run system check'}
          </button>
        </div>
        {note ? (
          <p role="status" className="mx-4 mt-4 flex items-center gap-2 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper md:mx-5">
            <CheckCircle2 size={16} className="shrink-0 text-volt" aria-hidden /> {note}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mx-4 mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper md:mx-5">
            {error}
          </p>
        ) : null}
        <div className="p-4 md:p-5" data-guide-id="admin-mechanic-latest">
          {!run ? (
            <div className="rounded-xl border border-dashed border-line bg-ink/40 p-5 text-sm text-muted">
              <p className="font-semibold text-paper">No system check has run yet.</p>
              <p className="mt-1">
                Run the first check now, or wait for the daily scheduled run ({view.config.scheduleLabel}). Nothing is created or charged
                by Mechanic — it only reads system health and applies the small safe fixes listed below.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider ${runStyle?.cls || ''}`}>
                      {runStyle?.label || run.status}
                    </span>
                    <span className="rounded-full border border-line px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-muted">
                      {run.trigger === 'manual' ? 'Manual run' : 'Daily scheduled'}
                    </span>
                  </div>
                  <h3 className="font-display mt-2 text-2xl font-bold text-paper">{run.headline}</h3>
                  <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{run.summary}</p>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Clock size={13} aria-hidden /> {fmtWhen(run.finished_at || run.created_at)}
                </p>
              </div>

              {run.ai_summary ? (
                <div className="rounded-xl border border-sky-400/25 bg-sky-400/[0.06] px-4 py-3">
                  <p className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-sky-300">
                    <Sparkles size={13} aria-hidden /> Mechanic&apos;s plain-language note
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-paper/90">{run.ai_summary}</p>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: 'Checks run', value: run.checks_run, tone: 'text-paper' },
                  { label: 'Healthy', value: run.ok_count, tone: 'text-volt' },
                  { label: 'Fixed automatically', value: run.fixed_count, tone: 'text-sky-300' },
                  { label: 'Needs attention', value: run.unresolved_count, tone: run.unresolved_count ? 'text-orange' : 'text-paper' },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-line bg-ink/45 px-3.5 py-3">
                    <p className="text-[0.66rem] font-bold uppercase tracking-wider text-muted">{k.label}</p>
                    <p className={`font-display mt-1 text-3xl font-bold ${k.tone}`}>{k.value}</p>
                  </div>
                ))}
              </div>

              {run.error ? (
                <p className="rounded-xl border border-red-500/35 bg-red-500/[0.07] px-4 py-3 text-sm text-paper/90">
                  <span className="font-semibold text-red-300">Technical error:</span> {run.error}
                </p>
              ) : null}

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-paper">Findings from this run</h4>
                  <p className="text-xs text-muted">
                    {run.trigger === 'manual' && run.actor_email ? `Run by ${run.actor_email} · ` : ''}
                    Took {fmtDuration(run.duration_ms)}
                  </p>
                </div>
                <div className="space-y-2">
                  {findings.map((f, i) => (
                    <FindingItem key={f.id || `${f.check_key}-${i}`} finding={f} defaultOpen={f.status === 'unresolved'} />
                  ))}
                  {!findings.length ? (
                    <p className="rounded-xl border border-line bg-ink/40 px-4 py-3 text-sm text-muted">
                      No findings were recorded for this run. Try running the check again.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="card overflow-hidden" data-guide-id="admin-mechanic-history">
          <header className="flex items-center gap-2 border-b border-line px-4 py-3 md:px-5">
            <History size={16} className="text-volt" aria-hidden />
            <h3 className="font-display text-lg font-bold uppercase tracking-wide text-paper">Run history</h3>
            <span className="ml-auto text-xs text-muted">Last {view.runs.length || 0}</span>
          </header>
          <div className="p-4 md:p-5">
            {view.runs.length ? (
              <ul className="space-y-2">
                {view.runs.map((r) => {
                  const s = RUN_STYLE[r.status] || RUN_STYLE.attention;
                  return (
                    <li key={r.id || `${r.created_at}-${r.trigger}`} className="rounded-xl border border-line bg-ink/40 px-3.5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider ${s.cls}`}>{s.label}</span>
                        <span className="text-sm font-semibold text-paper">{r.headline}</span>
                        <span className="ml-auto text-[0.7rem] text-muted">{fmtWhen(r.created_at)}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted">{r.summary}</p>
                      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.7rem] text-muted">
                        <span>{r.trigger === 'manual' ? 'Manual' : 'Scheduled'}{r.actor_email && r.trigger === 'manual' ? ` · ${r.actor_email}` : ''}</span>
                        <span>{r.checks_run} checks</span>
                        <span className="text-volt">{r.ok_count} healthy</span>
                        <span className="text-sky-300">{r.fixed_count} fixed</span>
                        <span className={r.unresolved_count ? 'text-orange' : ''}>{r.unresolved_count} open</span>
                        <span>{fmtDuration(r.duration_ms)}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">Past runs will appear here after the first check.</p>
            )}
          </div>
        </section>

        <div className="space-y-5">
          <section className="card overflow-hidden">
            <header className="flex items-center gap-2 border-b border-line px-4 py-3 md:px-5">
              <ShieldCheck size={16} className="text-volt" aria-hidden />
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-paper">How it is configured</h3>
            </header>
            <div className="grid gap-2 p-4 text-sm md:p-5">
              <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-ink/40 px-3 py-2">
                <span className="text-muted">Schedule</span>
                <span className="text-right font-semibold text-paper">{view.config.scheduleLabel}</span>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-ink/40 px-3 py-2">
                <span className="text-muted">AI summary</span>
                <span className={`font-semibold ${view.config.freeAiConfigured ? 'text-volt' : 'text-orange'}`}>
                  {view.config.freeAiConfigured ? 'Configured' : 'Not configured (rule-based summary only)'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-ink/40 px-3 py-2">
                <span className="text-muted">Cron protection</span>
                <span className={`font-semibold ${view.config.cronConfigured ? 'text-volt' : 'text-orange'}`}>
                  {view.config.cronConfigured ? 'Secret set' : 'CRON_SECRET missing'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-ink/40 px-3 py-2">
                <span className="text-muted">Payments mode</span>
                <span className="font-semibold text-paper">{view.config.paymentsMode}</span>
              </div>
            </div>
          </section>

          <section className="card overflow-hidden" data-guide-id="admin-mechanic-guide-logs">
            <header className="flex items-center gap-2 border-b border-line px-4 py-3 md:px-5">
              <MessageCircle size={16} className="text-volt" aria-hidden />
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-paper">Recent Guide questions</h3>
            </header>
            <div className="p-4 md:p-5">
              {view.guideLogs.length ? (
                <ul className="space-y-2">
                  {view.guideLogs.map((g) => (
                    <li key={g.id} className="rounded-xl border border-line bg-ink/40 px-3.5 py-2.5 text-sm">
                      <div className="flex flex-wrap items-center gap-1.5 text-[0.66rem] font-bold uppercase tracking-wider">
                        <span
                          className={`rounded-full border px-2 py-0.5 ${
                            g.role === 'admin' ? 'border-sky-400/45 bg-sky-400/10 text-sky-300' : 'border-line text-muted'
                          }`}
                        >
                          {g.role}
                        </span>
                        {g.blocked ? (
                          <span className="rounded-full border border-orange/45 bg-orange/10 px-2 py-0.5 text-orange">Guardrail blocked</span>
                        ) : null}
                        {g.fallback ? (
                          <span className="rounded-full border border-line px-2 py-0.5 text-muted">Fallback reply</span>
                        ) : null}
                        {g.cache_hit ? (
                          <span className="rounded-full border border-line px-2 py-0.5 text-muted">Cache</span>
                        ) : null}
                        <span className="ml-auto font-medium normal-case tracking-normal text-muted">
                          {fmtWhen(g.created_at)}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 font-semibold text-paper">{g.question || '(empty question)'}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{g.reply}</p>
                      <p className="mt-1 text-[0.68rem] text-muted">
                        {g.path || '/'} · {g.model || 'unknown model'} · {g.latency_ms} ms
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <XCircle size={15} className="text-muted" aria-hidden /> No Guide questions have been logged yet.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
