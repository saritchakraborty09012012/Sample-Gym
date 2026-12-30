import { describe, expect, it } from 'vitest';
import {
  ADMIN_LEGACY_TOKEN_KEY,
  ADMIN_REMEMBER_KEY,
  ADMIN_SESSION_KEY,
  clearStoredAdminSession,
  isSessionExpiring,
  normalizeAdminEmail,
  parseStoredAdminSession,
  readRememberPreference,
  readStoredAdminSession,
  writeRememberPreference,
  writeStoredAdminSession,
  type AdminSession,
  type StorageLike,
} from '@/lib/admin-session';

function memStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

const baseSession: AdminSession = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  expires_at: 2_000_000_000,
  remember: true,
};

describe('admin sign-in helpers', () => {
  it('normalizes emails to lowercase', () => {
    expect(normalizeAdminEmail('Admin@ClubT3Gym.Local')).toBe('admin@clubt3gym.local');
    expect(normalizeAdminEmail('ADMIN@EXAMPLE.COM')).toBe('admin@example.com');
    expect(normalizeAdminEmail('already@lower.case')).toBe('already@lower.case');
    expect(normalizeAdminEmail('')).toBe('');
  });

  it('parses stored sessions safely', () => {
    expect(parseStoredAdminSession(null, true)).toBeNull();
    expect(parseStoredAdminSession('not json', true)).toBeNull();
    expect(parseStoredAdminSession('[]', true)).toBeNull();
    expect(parseStoredAdminSession(JSON.stringify({ refresh_token: 'r' }), false)).toBeNull();
    expect(parseStoredAdminSession(JSON.stringify(baseSession), true)).toEqual(baseSession);
    expect(parseStoredAdminSession(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: -5 }), false)).toEqual({
      access_token: 'a',
      refresh_token: 'r',
      expires_at: 0,
      remember: false,
    });
  });

  it('detects sessions that are expired or within the refresh skew', () => {
    const nowMs = 1_000_000_000;
    expect(isSessionExpiring({ expires_at: 0 }, nowMs)).toBe(false);
    expect(isSessionExpiring({ expires_at: nowMs / 1000 + 30 }, nowMs)).toBe(true);
    expect(isSessionExpiring({ expires_at: nowMs / 1000 + 60 }, nowMs)).toBe(true);
    expect(isSessionExpiring({ expires_at: nowMs / 1000 + 61 }, nowMs)).toBe(false);
    expect(isSessionExpiring({ expires_at: nowMs / 1000 - 10 }, nowMs)).toBe(true);
    expect(isSessionExpiring({ expires_at: nowMs / 1000 + 61 }, nowMs, 120)).toBe(true);
  });

  it('keeps a remembered session in localStorage only', () => {
    const local = memStorage();
    const tab = memStorage({ [ADMIN_LEGACY_TOKEN_KEY]: 'legacy-token' });
    writeStoredAdminSession(baseSession, { local, tab });
    expect(JSON.parse(local.data[ADMIN_SESSION_KEY])).toEqual({
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      expires_at: 2_000_000_000,
    });
    expect(tab.data[ADMIN_SESSION_KEY]).toBeUndefined();
    expect(tab.data[ADMIN_LEGACY_TOKEN_KEY]).toBeUndefined();
    expect(readStoredAdminSession({ local, tab })).toEqual(baseSession);
  });

  it('keeps a non-remembered session in sessionStorage only', () => {
    const local = memStorage({ [ADMIN_SESSION_KEY]: JSON.stringify(baseSession) });
    const tab = memStorage();
    writeStoredAdminSession({ ...baseSession, remember: false }, { local, tab });
    expect(local.data[ADMIN_SESSION_KEY]).toBeUndefined();
    expect(JSON.parse(tab.data[ADMIN_SESSION_KEY]).access_token).toBe('access-1');
    expect(readStoredAdminSession({ local, tab })).toMatchObject({ access_token: 'access-1', remember: false });
  });

  it('reads a legacy per-tab token when no newer session exists, preferring a saved session over it', () => {
    const local = memStorage({ [ADMIN_SESSION_KEY]: JSON.stringify(baseSession), [ADMIN_REMEMBER_KEY]: '1' });
    const tabOnlyLegacy = memStorage({ [ADMIN_LEGACY_TOKEN_KEY]: 'legacy-token' });
    expect(readStoredAdminSession({ local: memStorage(), tab: tabOnlyLegacy })).toEqual({
      access_token: 'legacy-token',
      refresh_token: '',
      expires_at: 0,
      remember: false,
    });
    // A kept session beats a stale legacy tab token.
    expect(readStoredAdminSession({ local, tab: tabOnlyLegacy })).toEqual(baseSession);
    const emptyTab = memStorage();
    clearStoredAdminSession({ local, tab: emptyTab });
    expect(readStoredAdminSession({ local, tab: emptyTab })).toBeNull();
    expect(local.data[ADMIN_SESSION_KEY]).toBeUndefined();
    expect(local.data[ADMIN_REMEMBER_KEY]).toBe('1'); // checkbox preference is not a credential
    expect(emptyTab.data).toEqual({});
  });

  it('clears every stored credential on sign-out', () => {
    const local = memStorage({ [ADMIN_SESSION_KEY]: JSON.stringify(baseSession), [ADMIN_REMEMBER_KEY]: '1' });
    const tab = memStorage({ [ADMIN_LEGACY_TOKEN_KEY]: 'legacy-token', [ADMIN_SESSION_KEY]: JSON.stringify(baseSession) });
    clearStoredAdminSession({ local, tab });
    expect(readStoredAdminSession({ local, tab })).toBeNull();
    expect(local.data[ADMIN_SESSION_KEY]).toBeUndefined();
    expect(local.data[ADMIN_REMEMBER_KEY]).toBe('1'); // checkbox preference is not a credential
    expect(tab.data).toEqual({});
  });

  it('remembers the checkbox choice for the next sign-in (default unchecked)', () => {
    const local = memStorage();
    const tab = memStorage();
    expect(readRememberPreference({ local, tab })).toBe(false);
    writeRememberPreference(true, { local, tab });
    expect(readRememberPreference({ local, tab })).toBe(true);
    writeRememberPreference(false, { local, tab });
    expect(readRememberPreference({ local, tab })).toBe(false);
  });
});
