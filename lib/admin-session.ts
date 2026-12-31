/**
 * Browser session storage for the staff admin panel.
 *
 * - "Keep me signed in" (checked): the full Supabase session (access token + refresh token +
 *   expiry) is kept in localStorage, so the admin stays signed in after closing the browser and
 *   the access token is silently refreshed when it expires.
 * - Unchecked: the session lives in sessionStorage only (this browser tab); closing the tab signs out.
 *
 * Signing out clears both storages.
 */

export const ADMIN_SESSION_KEY = 't3_admin_session';
export const ADMIN_LEGACY_TOKEN_KEY = 't3_admin_token';
export const ADMIN_REMEMBER_KEY = 't3_admin_remember';
/**
 * Same-tab event fired after the stored admin session is written or cleared. `storage` events only reach
 * other tabs, so UI that shows role-dependent state (for example the T3 Guide) listens to this to re-ask
 * the server which role the browser has. The event carries no token and grants nothing by itself.
 */
export const AUTH_CHANGED_EVENT = 't3-auth-changed';
/** Refresh the access token when it is this many seconds away from expiring. */
export const ADMIN_SESSION_SKEW_SEC = 60;

export type AdminSession = {
  access_token: string;
  refresh_token: string;
  /** Unix timestamp in seconds; 0 means unknown (legacy per-tab token without a refresh token). */
  expires_at: number;
  /** true = kept in localStorage across browser restarts; false = sessionStorage for this tab only. */
  remember: boolean;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type SessionStorages = {
  local: StorageLike | null;
  tab: StorageLike | null;
};

/** Emails are stored and compared in lowercase; the sign-in boxes also lowercase what is typed. */
export function normalizeAdminEmail(value: string): string {
  return value.toLowerCase();
}

export function parseStoredAdminSession(raw: string | null, remember: boolean): AdminSession | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const value = parsed as Record<string, unknown>;
  const access_token = typeof value.access_token === 'string' ? value.access_token : '';
  const refresh_token = typeof value.refresh_token === 'string' ? value.refresh_token : '';
  if (!access_token) return null;
  const expires_at =
    typeof value.expires_at === 'number' && Number.isFinite(value.expires_at) && value.expires_at >= 0 ? value.expires_at : 0;
  return { access_token, refresh_token, expires_at, remember };
}

export function isSessionExpiring(
  session: Pick<AdminSession, 'expires_at'>,
  nowMs: number = Date.now(),
  skewSec: number = ADMIN_SESSION_SKEW_SEC,
): boolean {
  if (!session.expires_at) return false;
  return session.expires_at * 1000 - nowMs <= skewSec * 1000;
}

function safeStorage(pick: () => StorageLike): StorageLike | null {
  try {
    return pick();
  } catch {
    return null;
  }
}

export function defaultStorages(): SessionStorages {
  if (typeof window === 'undefined') return { local: null, tab: null };
  return {
    local: safeStorage(() => window.localStorage),
    tab: safeStorage(() => window.sessionStorage),
  };
}

function read(storage: StorageLike | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: StorageLike | null, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    /* quota exceeded or storage disabled: sign-in still works for this page view */
  }
}

function remove(storage: StorageLike | null, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Tells the T3 Guide (and any other listener) that the signed-in role may have changed. */
export function notifyAuthChanged(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

/** Reads the per-tab session first, then the kept (localStorage) session, then a legacy tab token. */
export function readStoredAdminSession(storages: SessionStorages = defaultStorages()): AdminSession | null {
  const tab = parseStoredAdminSession(read(storages.tab, ADMIN_SESSION_KEY), false);
  if (tab) return tab;
  const kept = parseStoredAdminSession(read(storages.local, ADMIN_SESSION_KEY), true);
  if (kept) return kept;
  const legacy = read(storages.tab, ADMIN_LEGACY_TOKEN_KEY);
  if (legacy) return { access_token: legacy, refresh_token: '', expires_at: 0, remember: false };
  return null;
}

export function writeStoredAdminSession(session: AdminSession, storages: SessionStorages = defaultStorages()): void {
  const raw = JSON.stringify({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at,
  });
  if (session.remember) {
    write(storages.local, ADMIN_SESSION_KEY, raw);
    remove(storages.tab, ADMIN_SESSION_KEY);
  } else {
    write(storages.tab, ADMIN_SESSION_KEY, raw);
    remove(storages.local, ADMIN_SESSION_KEY);
  }
  remove(storages.tab, ADMIN_LEGACY_TOKEN_KEY);
  notifyAuthChanged();
}

export function clearStoredAdminSession(storages: SessionStorages = defaultStorages()): void {
  remove(storages.local, ADMIN_SESSION_KEY);
  remove(storages.tab, ADMIN_SESSION_KEY);
  remove(storages.tab, ADMIN_LEGACY_TOKEN_KEY);
  notifyAuthChanged();
}

/** Remembers the checkbox choice for the next sign-in screen (default: unchecked). */
export function readRememberPreference(storages: SessionStorages = defaultStorages()): boolean {
  return read(storages.local, ADMIN_REMEMBER_KEY) === '1';
}

export function writeRememberPreference(remember: boolean, storages: SessionStorages = defaultStorages()): void {
  write(storages.local, ADMIN_REMEMBER_KEY, remember ? '1' : '0');
}
