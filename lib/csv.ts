/** CSV helpers shared by the admin export API and the client-side table export. */

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Avoid CSV formula injection in spreadsheet apps.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export type CsvColumn = { key: string; label?: string };

/**
 * Build an Excel-friendly UTF-8 CSV (BOM + CRLF). Without `columns` the keys of the
 * first row are used, in order.
 */
export function toCsv(rows: Record<string, unknown>[], columns?: CsvColumn[]): string {
  if (!rows.length) return '';
  const cols: CsvColumn[] = columns?.length ? columns : Object.keys(rows[0]).map((key) => ({ key }));
  const lines = [cols.map((c) => csvCell(c.label ?? c.key)).join(',')];
  for (const r of rows) lines.push(cols.map((c) => csvCell(r[c.key])).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export function csvFilename(prefix: string, now = new Date()): string {
  const stamp = now.toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
  return `${prefix}-${stamp}.csv`;
}

/** Trigger a client-side download for a Blob/string. Browser only. */
export function downloadCsv(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
