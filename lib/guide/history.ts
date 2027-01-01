import { GUIDE_HISTORY_TTL_DAYS, type GuideRole } from './types';

/** Local-only Guide chat history (D-047). Saved in localStorage for exactly 7 days, then auto-deleted. */
export const GUIDE_HISTORY_KEY = 't3_guide_history_v1';
export const GUIDE_HISTORY_TTL_MS = GUIDE_HISTORY_TTL_DAYS * 24 * 60 * 60 * 1000;
export const GUIDE_HISTORY_MAX_SESSIONS = 40;
export const GUIDE_HISTORY_MAX_MESSAGES = 80;
export const GUIDE_HISTORY_TITLE_MAX = 46;

export type StoredGuideMessage = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
};

export type GuideHistorySession = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  role: GuideRole;
  messages: StoredGuideMessage[];
};

export type GuideHistoryGroup = { key: string; label: string; sessions: GuideHistorySession[] };

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function isRole(v: unknown): v is GuideRole {
  return v === 'guest' || v === 'member' || v === 'admin';
}

function finiteTime(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/** Local calendar day key (YYYY-M-D) used for grouping history under date headings. */
export function historyDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Short clock label such as "6:40 pm". */
export function formatHistoryTime(ts: number): string {
  const d = new Date(ts);
  const h24 = d.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h12}:${m} ${h24 >= 12 ? 'pm' : 'am'}`;
}

/** Date heading for a group: Today, Yesterday, or a fixed English label like "Mon, 29 Dec" (year added if different). */
export function historyDateLabel(ts: number, now: number = Date.now()): string {
  if (historyDayKey(ts) === historyDayKey(now)) return 'Today';
  const y = new Date(now);
  const yesterday = new Date(y.getFullYear(), y.getMonth(), y.getDate() - 1, 12).getTime();
  if (historyDayKey(ts) === historyDayKey(yesterday)) return 'Yesterday';
  const d = new Date(ts);
  const year = d.getFullYear() !== y.getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${year}`;
}

/**
 * Auto-generates a session name from the first user message (never from assistant text, so admin-only
 * answers can never become a title a different role sees). Falls back to a neutral date/time label.
 */
export function autoSessionTitle(messages: { role: string; content: string }[], createdAt: number = Date.now()): string {
  const first = messages.find((m) => m.role === 'user' && typeof m.content === 'string' && m.content.trim());
  if (!first) return `Chat · ${formatHistoryTime(createdAt)}`;
  const clean = first.content.replace(/\s+/g, ' ').trim();
  if (clean.length <= GUIDE_HISTORY_TITLE_MAX) {
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  let cut = clean.slice(0, GUIDE_HISTORY_TITLE_MAX - 1);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace >= 18) cut = cut.slice(0, lastSpace);
  cut = cut.replace(/[\s,.;:!?-]+$/, '');
  return `${cut.charAt(0).toUpperCase() + cut.slice(1)}…`;
}

/** Cleans one untrusted stored session; returns null when it is unusable. */
export function sanitizeSession(raw: unknown, now: number = Date.now()): GuideHistorySession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.id !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(s.id)) return null;
  const updatedAt = finiteTime(s.updatedAt);
  const createdAt = finiteTime(s.createdAt) ?? updatedAt;
  if (updatedAt === null || createdAt === null) return null;
  // Expired (older than 7 days) or bogus future timestamps are dropped.
  if (now - updatedAt >= GUIDE_HISTORY_TTL_MS) return null;
  if (updatedAt > now + 24 * 60 * 60 * 1000) return null;
  const role: GuideRole = isRole(s.role) ? s.role : 'guest';
  const rawMessages = Array.isArray(s.messages) ? s.messages : [];
  const messages: StoredGuideMessage[] = [];
  for (const item of rawMessages.slice(-GUIDE_HISTORY_MAX_MESSAGES)) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    if (typeof m.content !== 'string') continue;
    const content = m.content.replace(/\u0000/g, '').trim().slice(0, 2000);
    if (!content) continue;
    messages.push({ id: messages.length + 1, role: m.role, content });
  }
  if (!messages.some((m) => m.role === 'user')) return null;
  const title = typeof s.title === 'string' && s.title.trim() ? s.title.trim().slice(0, 80) : autoSessionTitle(messages, createdAt);
  return { id: s.id, title, createdAt, updatedAt, role, messages: messages.slice(-GUIDE_HISTORY_MAX_MESSAGES) };
}

/** Drops sessions older than 7 days, invalid entries and duplicates; newest first; capped. */
export function pruneHistory(raw: unknown, now: number = Date.now()): GuideHistorySession[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: GuideHistorySession[] = [];
  for (const item of raw) {
    const s = sanitizeSession(item, now);
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  out.sort((a, b) => b.updatedAt - a.updatedAt);
  return out.slice(0, GUIDE_HISTORY_MAX_SESSIONS);
}

/** Parses the localStorage payload `{ v: 1, sessions: [...] }` defensively; never throws. */
export function parseStoredHistory(rawText: string | null | undefined, now: number = Date.now()): GuideHistorySession[] {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  try {
    const parsed = JSON.parse(rawText) as { sessions?: unknown } | unknown[];
    const sessions = Array.isArray(parsed) ? parsed : (parsed as { sessions?: unknown })?.sessions;
    return pruneHistory(sessions, now);
  } catch {
    return [];
  }
}

export function serializeHistory(sessions: GuideHistorySession[]): string {
  return JSON.stringify({ v: 1, sessions });
}

/** Upserts a session into a list, pruning expired ones first, newest first, capped. */
export function upsertSession(sessions: GuideHistorySession[], session: GuideHistorySession, now: number = Date.now()): GuideHistorySession[] {
  const rest = (Array.isArray(sessions) ? sessions : []).filter((s) => s && s.id !== session.id);
  return pruneHistory([session, ...rest], now);
}

/**
 * D-051: removes one user prompt and the assistant reply directly after it (if any). Other turns stay untouched.
 * Returns a copy; when the prompt id is not found (or is not a user prompt) the messages are returned unchanged.
 */
export function removePromptTurn<T extends { id: number; role: 'user' | 'assistant' }>(messages: T[], promptId: number): T[] {
  const list = Array.isArray(messages) ? messages : [];
  const idx = list.findIndex((m) => m && m.id === promptId && m.role === 'user');
  if (idx < 0) return list.slice();
  let end = idx + 1;
  if (list[end] && list[end].role === 'assistant') end += 1;
  return [...list.slice(0, idx), ...list.slice(end)];
}

/** Groups sessions by the local calendar day of their last activity, newest day first. */
export function groupHistoryByDate(sessions: GuideHistorySession[], now: number = Date.now()): GuideHistoryGroup[] {
  const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  const groups: GuideHistoryGroup[] = [];
  for (const s of sorted) {
    const key = historyDayKey(s.updatedAt);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.sessions.push(s);
    else groups.push({ key, label: historyDateLabel(s.updatedAt, now), sessions: [s] });
  }
  return groups;
}

/** Storage adapter (localStorage when available, in-memory fallback for private mode failures). */
export function readHistoryStorage(): GuideHistorySession[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    return parseStoredHistory(window.localStorage.getItem(GUIDE_HISTORY_KEY), Date.now());
  } catch {
    return [];
  }
}

export function writeHistoryStorage(sessions: GuideHistorySession[]): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(GUIDE_HISTORY_KEY, serializeHistory(sessions));
    return true;
  } catch {
    return false;
  }
}

/** Removes every stored session (used by QA/tests and a future clear-history control). */
export function clearHistoryStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) window.localStorage.removeItem(GUIDE_HISTORY_KEY);
  } catch {
    /* ignore */
  }
}
