'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronRight, Download, Loader2, RefreshCw } from 'lucide-react';
import type { Row } from './shared';

export type ExportItem = { type: string; label: string };
export type ExportRowsResult = { rows?: Row[]; error?: string };

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; rows: Row[] }
  | { status: 'error'; error: string };

const LABEL_OVERRIDES: Record<string, string> = {
  id: 'ID',
  entity_id: 'Entity ID',
  admin_id: 'Admin ID',
  actor_email: 'Actor email',
  plan_name: 'Plan name',
  plan_slug: 'Plan slug',
  price_inr: 'Price (INR)',
  joining_fee_inr: 'Joining fee (INR)',
  price_paid_inr: 'Price paid (INR)',
  amount_inr: 'Amount (INR)',
  utm_source: 'UTM source',
  utm_medium: 'UTM medium',
  utm_campaign: 'UTM campaign',
  razorpay_order_id: 'Razorpay order ID',
  razorpay_payment_id: 'Razorpay payment ID',
  is_super_admin: 'Super admin',
  terms_status: 'Terms status',
};

function columnLabel(key: string): string {
  if (LABEL_OVERRIDES[key]) return LABEL_OVERRIDES[key];
  const words = key.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function columnKeys(rows: Row[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows.slice(0, 50)) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  }
  return out;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function DataPreview({ rows }: { rows: Row[] }) {
  const cols = columnKeys(rows);
  if (!cols.length) return <p className="rounded-xl border border-dashed border-line px-3 py-4 text-xs text-muted">No columns to show.</p>;
  return (
    <div>
      <div className="max-h-80 overflow-auto rounded-xl border border-line bg-ink/60">
        <table className="w-full min-w-max border-collapse">
          <thead className="sticky top-0 z-10 bg-panel-2">
            <tr className="border-b border-line">
              {cols.map((c) => (
                <th key={c} scope="col" className="whitespace-nowrap px-3 py-2 text-left text-[0.68rem] font-bold uppercase tracking-wider text-muted">
                  {columnLabel(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={String(r.id ?? `row-${i}`)} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02]">
                {cols.map((c) => {
                  const text = cellText(r[c]);
                  return (
                    <td key={c} className="px-3 py-2 align-top text-xs text-paper/90">
                      {text ? (
                        <span className="block max-w-[320px] truncate" title={text.length > 40 ? text : undefined}>
                          {text}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[0.68rem] text-muted">
        {rows.length} {rows.length === 1 ? 'row' : 'rows'} shown · download CSV for the full export.
      </p>
    </div>
  );
}

/**
 * Overview export panel: a list of datasets where each row has a chevron to
 * expand a live data table preview and a Download button on the far right.
 */
export default function ExportList({
  items,
  onExport,
  loadRows,
}: {
  items: ExportItem[];
  onExport: (type: string) => void | Promise<void>;
  loadRows: (resource: string) => Promise<ExportRowsResult>;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [data, setData] = useState<Record<string, LoadState>>({});
  const [downloading, setDownloading] = useState<Record<string, boolean>>({});

  async function fetchRows(type: string) {
    setData((d) => ({ ...d, [type]: { status: 'loading' } }));
    const res = await loadRows(type);
    if (res.rows) setData((d) => ({ ...d, [type]: { status: 'ready', rows: res.rows! } }));
    else setData((d) => ({ ...d, [type]: { status: 'error', error: res.error || 'Could not load data.' } }));
  }

  function toggle(type: string) {
    const next = !open[type];
    setOpen((o) => ({ ...o, [type]: next }));
    if (next && !data[type]) void fetchRows(type);
  }

  async function download(type: string) {
    setDownloading((s) => ({ ...s, [type]: true }));
    try {
      await onExport(type);
    } finally {
      setDownloading((s) => ({ ...s, [type]: false }));
    }
  }

  return (
    <ul aria-label="Export datasets" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-ink-2/50">
      {items.map((item) => {
        const isOpen = Boolean(open[item.type]);
        const state = data[item.type];
        const panelId = `export-data-${item.type}`;
        return (
          <li key={item.type}>
            <div className="flex items-center justify-between gap-2 px-2 py-1 sm:px-3">
              <button
                type="button"
                onClick={() => toggle(item.type)}
                aria-expanded={isOpen}
                aria-controls={panelId}
                className="group flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt sm:min-h-0"
              >
                <ChevronRight
                  size={16}
                  aria-hidden
                  className={`shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-90 text-volt' : 'text-muted group-hover:text-paper'}`}
                />
                <span className="truncate text-sm font-semibold text-paper">{item.label}</span>
                {state?.status === 'ready' ? (
                  <span className="ml-1 shrink-0 rounded-full border border-line px-2 py-0.5 text-[0.66rem] font-semibold text-muted">
                    {state.rows.length} {state.rows.length === 1 ? 'row' : 'rows'}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => void download(item.type)}
                disabled={Boolean(downloading[item.type])}
                aria-label={`Download ${item.label} CSV`}
                title={`Download ${item.label} (CSV)`}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt disabled:opacity-60 sm:min-h-0 sm:px-3 sm:py-1.5"
              >
                {downloading[item.type] ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Download size={13} aria-hidden />}
                <span>Download</span>
              </button>
            </div>
            {isOpen ? (
              <div id={panelId} role="region" aria-label={`${item.label} data`} className="px-3 pb-3 sm:px-4 sm:pb-4">
                {!state || state.status === 'loading' ? (
                  <p role="status" className="flex items-center gap-2 rounded-xl border border-line bg-panel/60 px-3 py-4 text-xs text-muted">
                    <Loader2 size={14} className="animate-spin text-volt" aria-hidden /> Loading {item.label.toLowerCase()} data…
                  </p>
                ) : state.status === 'error' ? (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange/40 bg-orange/10 px-3 py-3 text-xs text-paper">
                    <span className="flex items-start gap-2">
                      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-orange" aria-hidden /> {state.error}
                    </span>
                    <button
                      type="button"
                      onClick={() => void fetchRows(item.type)}
                      className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 font-semibold text-paper transition-colors hover:border-volt/60 hover:text-volt"
                    >
                      <RefreshCw size={12} aria-hidden /> Retry
                    </button>
                  </div>
                ) : state.rows.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line px-3 py-4 text-xs text-muted">
                    No rows yet — nothing has been recorded in {item.label.toLowerCase()}.
                  </p>
                ) : (
                  <DataPreview rows={state.rows} />
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
