/**
 * D-059/D-068: strict helpers for the visual page-screen context the T3 Guide receives with a question.
 * D-068: the screenshot is captured automatically from the site's own page DOM at question time (no
 * screen-share permission or browser picker is involved).
 * A screenshot is accepted only as a base64 JPEG/PNG/WebP data URL; remote URLs and SVG are rejected.
 * Screenshots are never stored or logged - they are passed in memory to the vision model only.
 */

export const SCREEN_IMAGE_MAX_CHARS = 1_500_000;
export const SCREEN_TEXT_MAX_CHARS = 3600;

const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/** True when the value is an accepted screenshot data URL within the size and base64 limits. */
export function normalizeScreenImage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > SCREEN_IMAGE_MAX_CHARS) return null;
  const match = IMAGE_DATA_URL_RE.exec(value);
  if (!match) return null;
  const base64 = match[2];
  if (base64.length < 32 || base64.length % 4 !== 0) return null;
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) return null;
  return value;
}

/** Heuristic: the question is asking about what is visibly on the user's screen/page (so vision should answer). */
export function questionRefersToScreen(message: string): boolean {
  return /\b(screen|display|see|look|dekho|dekh|dikh\w*|dikha\w*|visible|black|blank|white|loading|stuck|error|problem|issue|broken|this|yeh|ye|yaha|yahan|page|button|form|popup|show|showing|wrong)\b/i.test(
    message,
  );
}

/** Normalises the visible page-text fallback: plain text only, controls stripped, length capped. */
export function normalizeScreenText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, SCREEN_TEXT_MAX_CHARS);
}
