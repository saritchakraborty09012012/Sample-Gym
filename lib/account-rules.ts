/**
 * D-044 account + billing rules shared by the member/staff pages, API routes and unit tests.
 * Pure module (no server or browser imports).
 */

export const ACCOUNT_KINDS = ['admin', 'member', 'trainer'] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  admin: 'admin',
  member: 'member',
  trainer: 'trainer',
};

/** Clear message when an email is registered under a different account kind. */
export function wrongKindMessage(actual: AccountKind, wanted: AccountKind): string {
  if (wanted === 'admin') {
    return actual === 'trainer'
      ? 'This email is registered as a trainer account, not an admin.'
      : 'This email is registered as a member account, not an admin.';
  }
  if (wanted === 'member') {
    return actual === 'admin'
      ? 'This email is registered as an admin account. Use the admin login.'
      : 'This email is registered as a trainer account. Use the trainer login.';
  }
  return actual === 'admin'
    ? 'This email is an admin account. Use the admin login.'
    : 'This email is a member account, not a trainer account. Use the member login.';
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;
export const RESTORE_WINDOW_DAYS = 30;

export const PAYMENT_MODES = ['cash', 'upi', 'card', 'netbanking', 'cheque', 'other'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  cheque: 'Cheque',
  other: 'Other',
};

/** Emails are always trimmed and lower-cased before they are stored, looked up or compared. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  const v = normalizeEmail(value);
  return v.length > 3 && v.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/** Returns a human-readable problem with the chosen password, or null when it is acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (password.length > PASSWORD_MAX_LENGTH) return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Use at least one letter and one number.';
  return null;
}

/** Returns a human-readable problem with the date of birth (YYYY-MM-DD), or null when valid. */
export function dobProblem(dob: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return 'Enter your date of birth.';
  const d = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dob) return 'Enter a valid date of birth.';
  if (d.getUTCFullYear() < 1900) return 'Enter a valid date of birth.';
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (d.getTime() > today.getTime()) return 'Date of birth cannot be in the future.';
  return null;
}

/**
 * Whole days left in the 30-day restore window (0 when it has passed or no date is stored).
 * Clamped to RESTORE_WINDOW_DAYS so a small clock difference between the browser and the
 * database never shows "31 days" right after a removal.
 */
export function restoreDaysLeft(restoreUntil: string | Date | null | undefined, now: Date = new Date()): number {
  if (!restoreUntil) return 0;
  const t = restoreUntil instanceof Date ? restoreUntil.getTime() : Date.parse(restoreUntil);
  if (Number.isNaN(t)) return 0;
  const ms = t - now.getTime();
  return ms <= 0 ? 0 : Math.min(RESTORE_WINDOW_DAYS, Math.ceil(ms / 86_400_000));
}

export function paymentChannel(gateway: string | null | undefined): 'offline' | 'online' {
  return gateway === 'offline' ? 'offline' : 'online';
}

function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/** Label for how a payment was made: explicit offline mode first, then gateway method, then a dash. */
export function paymentModeLabel(mode: string | null | undefined, method?: string | null): string {
  const raw = (mode || method || '').trim().toLowerCase();
  if (!raw) return '—';
  if ((PAYMENT_MODES as readonly string[]).includes(raw)) return PAYMENT_MODE_LABELS[raw as PaymentMode];
  return titleCase(raw);
}

/** Last 10 digits of a phone number (Indian mobile), or '' when fewer than 10 digits are present. */
export function phoneDigits10(value: string | null | undefined): string {
  const digits = (value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

/** Whole days from today (India Standard Time calendar date, same as membership dates) until a YYYY-MM-DD date. */
export function daysUntil(dateStr: string | null | undefined, now: Date = new Date()): number | null {
  if (!dateStr) return null;
  const t = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  const todayIso = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const today = Date.parse(`${todayIso}T00:00:00Z`);
  return Math.round((t - today) / 86_400_000);
}

/** ISO timestamp for the day `days` from now (used for the restore deadline). */
export function restoreDeadline(from: Date = new Date(), days: number = RESTORE_WINDOW_DAYS): string {
  return new Date(from.getTime() + days * 86_400_000).toISOString();
}
