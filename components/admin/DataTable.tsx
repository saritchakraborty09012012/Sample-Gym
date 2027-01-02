'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Columns3,
  Copy,
  Download,
  Filter,
  RotateCcw,
  Search,
} from 'lucide-react';
import { csvFilename, downloadCsv, toCsv } from '@/lib/csv';

export type SortDir = 'asc' | 'desc';

export type DataColumn<T> = {
  key: string;
  label: string;
  /** Raw value used for sorting, filtering and search. Defaults to row[key]. */
  get?: (row: T) => unknown;
  /** Optional cell renderer; defaults to the raw value. */
  render?: (row: T) => ReactNode;
  /** Custom value for CSV/clipboard export. Defaults to the raw value. */
  exportValue?: (row: T) => unknown;
  sortable?: boolean;
  hideByDefault?: boolean;
  align?: 'left' | 'right' | 'center';
  cellClassName?: string;
  headerClassName?: string;
};

type DataTableProps<T> = {
  rows: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T, index: number) => string;
  empty?: string;
  exportName?: string;
  canExport?: boolean;
  actions?: (row: T) => ReactNode;
  actionsLabel?: string;
  initialPageSize?: number;
  initialSort?: { key: string; dir: SortDir };
  toolbarExtra?: ReactNode;
  title?: string;
  subtitle?: string;
};

const PAGE_SIZES = [10, 25, 50, 100, 250];

function rawValue<T>(row: T, col: DataColumn<T>): unknown {
  if (col.get) return col.get(row);
  return (row as Record<string, unknown>)?.[col.key];
}

function searchText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.toLowerCase();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v).toLowerCase();
  try {
    return JSON.stringify(v).toLowerCase();
  } catch {
    return String(v).toLowerCase();
  }
}

function compareValues(a: unknown, b: unknown): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1; // blanks always last
  if (bEmpty) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function defaultCell(v: unknown): ReactNode {
  if (v === null || v === undefined || v === '') return <span className="text-muted">—</span>;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.length ? v.join(', ') : <span className="text-muted">—</span>;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function tsvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.replace(/[\t\r\n]+/g, ' ');
}

/**
 * Spreadsheet-style data table: global search, per-column filters, sortable headers,
 * column visibility, pagination, copy-to-clipboard (TSV) and Excel-safe CSV export.
 */
export default function DataTable<T>({
  rows,
  columns,
  rowKey,
  empty = 'Nothing here yet.',
  exportName = 'export',
  canExport = false,
  actions,
  actionsLabel = 'Actions',
  initialPageSize = 25,
  initialSort,
  toolbarExtra,
  title,
  subtitle,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: SortDir } | null>(initialSort ?? null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const c of columns) if (c.hideByDefault) init[c.key] = true;
    return init;
  });
  const [copied, setCopied] = useState(false);
  // Columns menu: fixed-position panel so the table's scroll container can never clip it, and it
  // stays readable (solid dark surface, volt accents) both closed and open.
  const [colsOpen, setColsOpen] = useState(false);
  const [colsPos, setColsPos] = useState<{ top: number; left: number } | null>(null);
  const colsBtnRef = useRef<HTMLButtonElement>(null);
  const colsPanelRef = useRef<HTMLDivElement>(null);
  const COLS_PANEL_W = 240;
  const COLS_PANEL_H = 320;

  const visibleColumns = useMemo(() => columns.filter((c) => !hidden[c.key]), [columns, hidden]);
  const sortableColumns = useMemo(() => columns.filter((c) => c.sortable !== false), [columns]);

  const placeCols = useCallback(() => {
    const btn = colsBtnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(8, Math.min(r.right - COLS_PANEL_W, vw - COLS_PANEL_W - 8));
    const below = r.bottom + 6;
    const top = below + COLS_PANEL_H > vh - 8 && r.top - COLS_PANEL_H - 6 >= 8 ? r.top - COLS_PANEL_H - 6 : Math.max(8, Math.min(below, vh - 80));
    setColsPos({ top, left });
  }, []);

  const closeCols = useCallback(() => setColsOpen(false), []);

  useEffect(() => {
    if (!colsOpen) return;
    placeCols();
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (colsBtnRef.current?.contains(target) || colsPanelRef.current?.contains(target)) return;
      closeCols();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCols();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', placeCols);
    window.addEventListener('scroll', closeCols, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', placeCols);
      window.removeEventListener('scroll', closeCols, true);
    };
  }, [colsOpen, placeCols, closeCols]);

  const sortSelectValue = sort ? `${sort.key}:${sort.dir}` : '';
  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v.trim() !== '').length,
    [filters],
  );

  // Back to page 1 whenever the result set definition changes.
  useEffect(() => {
    setPage(0);
  }, [query, filters, sort, pageSize, rows]);

  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const columnFilters = Object.entries(filters)
      .map(([key, value]) => [key, value.trim().toLowerCase()] as const)
      .filter(([, value]) => value !== '');
    if (!tokens.length && !columnFilters.length) return rows;
    return rows.filter((row) => {
      if (tokens.length) {
        let haystack = '';
        for (const col of columns) haystack += ' ' + searchText(rawValue(row, col));
        for (const token of tokens) if (!haystack.includes(token)) return false;
      }
      for (const [key, value] of columnFilters) {
        const col = columns.find((c) => c.key === key);
        if (!col) continue;
        if (!searchText(rawValue(row, col)).includes(value)) return false;
      }
      return true;
    });
  }, [rows, columns, query, filters]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return filtered;
    const indexed = filtered.map((row, i) => ({ row, i, v: rawValue(row, col) }));
    indexed.sort((a, b) => {
      const c = compareValues(a.v, b.v);
      if (c !== 0) return sort.dir === 'asc' ? c : -c;
      return a.i - b.i; // stable
    });
    return indexed.map((x) => x.row);
  }, [filtered, columns, sort]);

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const start = currentPage * pageSize;
  const pageRows = sorted.slice(start, start + pageSize);
  const colSpan = visibleColumns.length + 1 + (actions ? 1 : 0);

  function toggleSort(key: string) {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  }

  function exportMatrix(): { header: string[]; body: unknown[][]; objects: Record<string, unknown>[] } {
    const cols = visibleColumns;
    const header = cols.map((c) => c.label);
    const objects: Record<string, unknown>[] = [];
    const body: unknown[][] = [];
    for (const row of sorted) {
      const obj: Record<string, unknown> = {};
      const line: unknown[] = [];
      for (const c of cols) {
        const v = c.exportValue ? c.exportValue(row) : rawValue(row, c);
        obj[c.key] = v;
        line.push(v);
      }
      objects.push(obj);
      body.push(line);
    }
    return { header, body, objects };
  }

  function handleExport() {
    if (!total) return;
    const { objects } = exportMatrix();
    const cols = visibleColumns.map((c) => ({ key: c.key, label: c.label }));
    downloadCsv(csvFilename(exportName), toCsv(objects, cols));
  }

  async function handleCopy() {
    if (!total) return;
    const { header, body } = exportMatrix();
    const text = [header.map(tsvCell).join('\t'), ...body.map((line) => line.map(tsvCell).join('\t'))].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt('Copy the table data (Ctrl+C):', text.slice(0, 20000));
    }
  }

  function resetView() {
    setQuery('');
    setFilters({});
    setSort(initialSort ?? null);
    setShowFilters(false);
    setPageSize(initialPageSize);
    setPage(0);
    const init: Record<string, boolean> = {};
    for (const c of columns) if (c.hideByDefault) init[c.key] = true;
    setHidden(init);
  }

  const sortIcon = (key: string) => {
    if (!sort || sort.key !== key) return <ChevronsUpDown size={13} className="shrink-0 opacity-45" aria-hidden />;
    return sort.dir === 'asc' ? (
      <ArrowUp size={13} className="shrink-0 text-volt" aria-hidden />
    ) : (
      <ArrowDown size={13} className="shrink-0 text-volt" aria-hidden />
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {title || subtitle ? (
          <div className="min-w-0">
            {title ? (
              <h2 className="font-display text-lg font-bold uppercase tracking-wide text-paper">
                {title} <span className="text-muted">({rows.length})</span>
              </h2>
            ) : null}
            {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {toolbarExtra}
          <label className="relative min-w-[190px] flex-1 sm:flex-none">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all columns…"
              aria-label="Search table"
              className="field !py-1.5 !pl-8 !text-xs"
            />
          </label>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-pressed={showFilters}
            className={`btn px-3 py-1.5 text-xs ${showFilters || activeFilterCount ? 'btn-volt' : 'btn-ghost'}`}
          >
            <Filter size={13} aria-hidden /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
          </button>
          {sortableColumns.length ? (
            <label
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                sort ? 'border-volt/60 bg-volt/10 text-paper' : 'border-line bg-ink/50 text-paper/85'
              }`}
              title={sort ? 'Sort column and direction' : 'Sort by a column'}
            >
              <ArrowDownUp size={13} className={sort ? 'text-volt' : 'text-muted'} aria-hidden />
              <span className="sr-only">Sort by</span>
              <select
                aria-label="Sort by"
                value={sortSelectValue}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) {
                    setSort(null);
                    return;
                  }
                  const idx = v.lastIndexOf(':');
                  setSort({ key: v.slice(0, idx), dir: v.slice(idx + 1) as SortDir });
                }}
                className="max-w-[160px] cursor-pointer bg-transparent text-xs font-semibold text-paper focus:outline-none"
              >
                <option value="" className="bg-panel-2 text-paper">
                  No sorting
                </option>
                {sortableColumns.map((c) => (
                  <optgroup key={c.key} label={c.label} className="bg-panel-2 text-muted">
                    <option value={`${c.key}:asc`} className="bg-panel-2 text-paper">
                      {c.label} — A to Z / low to high
                    </option>
                    <option value={`${c.key}:desc`} className="bg-panel-2 text-paper">
                      {c.label} — Z to A / high to low
                    </option>
                  </optgroup>
                ))}
              </select>
            </label>
          ) : null}
          <button
            ref={colsBtnRef}
            type="button"
            onClick={() => {
              if (colsOpen) {
                setColsOpen(false);
              } else {
                setColsOpen(true);
                window.requestAnimationFrame(placeCols);
              }
            }}
            aria-haspopup="true"
            aria-expanded={colsOpen}
            aria-controls="data-table-columns-menu"
            className={`${colsOpen ? 'btn btn-volt' : 'btn btn-ghost'} px-3 py-1.5 text-xs`}
          >
            <Columns3 size={13} aria-hidden /> Columns
          </button>
          <button type="button" onClick={resetView} className="btn btn-ghost px-3 py-1.5 text-xs" title="Reset search, filters, sort and columns">
            <RotateCcw size={13} aria-hidden /> Reset
          </button>
          {canExport ? (
            <>
              <button type="button" onClick={handleCopy} disabled={!total} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-50">
                <Copy size={13} aria-hidden /> {copied ? 'Copied!' : 'Copy'}
              </button>
              <button type="button" onClick={handleExport} disabled={!total} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-50">
                <Download size={13} aria-hidden /> Export CSV
              </button>
            </>
          ) : null}
        </div>
      </div>

      {colsOpen && colsPos ? (
        <div
          ref={colsPanelRef}
          id="data-table-columns-menu"
          role="group"
          aria-label="Show or hide columns"
          data-columns-menu="open"
          className="fixed z-[85] max-h-80 overflow-y-auto rounded-xl border border-volt/40 bg-[#161616] p-2 text-paper shadow-2xl shadow-black/70 ring-1 ring-black/60"
          style={{ top: colsPos.top, left: colsPos.left, width: COLS_PANEL_W }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2 pb-2">
            <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted">Show columns</span>
            <button type="button" onClick={closeCols} className="text-[0.68rem] font-semibold text-volt hover:text-paper" aria-label="Close columns menu">
              Done
            </button>
          </div>
          <div className="mt-1 space-y-0.5">
            {columns.map((c) => {
              const isHidden = Boolean(hidden[c.key]);
              const lastVisible = !isHidden && visibleColumns.length <= 1;
              return (
                <label
                  key={c.key}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                    isHidden ? 'text-paper/55 hover:bg-white/5' : 'bg-volt/[0.06] text-paper hover:bg-volt/15'
                  } ${lastVisible ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    disabled={lastVisible}
                    onChange={(e) => setHidden((prev) => ({ ...prev, [c.key]: !e.target.checked }))}
                    className="h-3.5 w-3.5 accent-volt"
                  />
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {lastVisible ? <span className="text-[0.6rem] uppercase tracking-wide text-muted">Required</span> : null}
                </label>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="overflow-auto rounded-2xl border border-line bg-ink/40" style={{ maxHeight: '70vh' }}>
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="w-10 border-b border-line bg-panel-2 px-3 py-2.5 text-left text-[0.68rem] font-bold uppercase tracking-wider text-muted">
                #
              </th>
              {visibleColumns.map((c) => {
                const sortable = c.sortable !== false;
                const active = sort?.key === c.key;
                const alignCls = c.align === 'right' ? 'text-right justify-end' : c.align === 'center' ? 'text-center justify-center' : 'text-left';
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={`border-b border-line bg-panel-2 px-3 py-2.5 text-[0.68rem] font-bold uppercase tracking-wider text-muted ${c.headerClassName || ''}`}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className={`inline-flex w-full items-center gap-1.5 whitespace-nowrap transition-colors hover:text-paper ${alignCls} ${active ? 'text-paper' : ''}`}
                        title={`Sort by ${c.label}`}
                      >
                        {c.label} {sortIcon(c.key)}
                      </button>
                    ) : (
                      <span className={`flex items-center gap-1.5 whitespace-nowrap ${alignCls}`}>{c.label}</span>
                    )}
                  </th>
                );
              })}
              {actions ? (
                <th className="border-b border-line bg-panel-2 px-3 py-2.5 text-right text-[0.68rem] font-bold uppercase tracking-wider text-muted">
                  {actionsLabel}
                </th>
              ) : null}
            </tr>
            {showFilters ? (
              <tr>
                <th className="border-b border-line bg-panel px-3 py-1.5" aria-label="Row number" />
                {visibleColumns.map((c) => (
                  <th key={c.key} className="border-b border-line bg-panel px-2 py-1.5 font-normal">
                    <input
                      value={filters[c.key] || ''}
                      onChange={(e) => setFilters((prev) => ({ ...prev, [c.key]: e.target.value }))}
                      placeholder={`Filter ${c.label.toLowerCase()}…`}
                      aria-label={`Filter by ${c.label}`}
                      className="w-full min-w-[84px] rounded-md border border-line bg-ink/70 px-2 py-1 text-xs font-normal normal-case tracking-normal text-paper placeholder:text-muted/70 focus:border-volt/60 focus:outline-none"
                    />
                  </th>
                ))}
                {actions ? <th className="border-b border-line bg-panel px-2 py-1.5" /> : null}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {pageRows.length ? (
              pageRows.map((row, i) => (
                <tr key={rowKey(row, start + i)} className="border-b border-white/5 last:border-0 hover:bg-white/[0.03]">
                  <td className="px-3 py-2.5 align-top text-xs text-muted">{start + i + 1}</td>
                  {visibleColumns.map((c) => {
                    const v = rawValue(row, c);
                    const alignCls = c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : '';
                    return (
                      <td key={c.key} className={`px-3 py-2.5 align-top text-paper/90 ${alignCls} ${c.cellClassName || ''}`}>
                        {c.render ? c.render(row) : defaultCell(v)}
                      </td>
                    );
                  })}
                  {actions ? (
                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">{actions(row)}</div>
                    </td>
                  ) : null}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-muted">
                  {rows.length ? 'No rows match the current search or filters.' : empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-2 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          Showing <span className="font-semibold text-paper">{total ? start + 1 : 0}</span>–
          <span className="font-semibold text-paper">{Math.min(start + pageSize, total)}</span> of{' '}
          <span className="font-semibold text-paper">{total}</span>
          {total !== rows.length ? ` (filtered from ${rows.length})` : ''}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5">
            Rows per page
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-md border border-line bg-ink/70 px-2 py-1 text-xs text-paper focus:border-volt/60 focus:outline-none"
              aria-label="Rows per page"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setPage(Math.max(0, currentPage - 1))}
            disabled={currentPage <= 0}
            className="btn btn-ghost !px-2 !py-1 text-xs disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft size={14} aria-hidden />
          </button>
          <span className="px-1">
            Page <span className="font-semibold text-paper">{currentPage + 1}</span> / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
            disabled={currentPage >= totalPages - 1}
            className="btn btn-ghost !px-2 !py-1 text-xs disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight size={14} aria-hidden />
          </button>
        </div>
      </div>
      {subtitle ? null : null}
    </div>
  );
}
