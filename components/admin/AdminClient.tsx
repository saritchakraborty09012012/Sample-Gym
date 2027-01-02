'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  BadgePercent,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Dumbbell,
  ExternalLink,
  Images,
  LayoutDashboard,
  Loader2,
  LogOut,
  Megaphone,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  Wrench,
  X,
  UserRoundCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { paymentChannel, paymentModeLabel } from '@/lib/account-rules';
import { ADMIN_EXTERNAL_LINKS } from '@/lib/admin-links';
import { getBrowserSupabase, revokeBrowserSession } from '@/lib/supabase-browser';
import { formatINR } from '@/lib/site';
import type { AdminPermission } from '@/lib/admin-permissions';
import {
  ADMIN_SESSION_KEY,
  ADMIN_SESSION_SKEW_SEC,
  clearStoredAdminSession,
  isSessionExpiring,
  normalizeAdminEmail,
  readRememberPreference,
  readStoredAdminSession,
  writeRememberPreference,
  writeStoredAdminSession,
  type AdminSession,
} from '@/lib/admin-session';
import DataTable, { type DataColumn } from './DataTable';
import ExportList, { type ExportItem } from './ExportList';
import AdminModal from './AdminModal';
import UpdatesTab from './UpdatesTab';
import AdminsTab from './AdminsTab';
import MembersTab from './MembersTab';
import OfflinePaymentModal from './OfflinePaymentModal';
import MechanicTab from './MechanicTab';
import PublishControl, { publishPillClass } from './PublishControl';
import ListField from './ListField';
import PermissionPicker from './PermissionPicker';
import { uploadImage } from './upload';
import type { AdminInfo, Row, TabSave } from './shared';
import type { MechanicDashboardResponse, MechanicRun } from '@/lib/mechanic/types';
import {
  isoToLocalInput,
  localInputToIso,
  offerPublishState,
  planPublishState,
  updatePublishState,
  PUBLISH_STATE_LABELS,
  type PublishState,
} from '@/lib/publish';
import { ADMIN_PERMISSIONS, DEFAULT_ADMIN_PERMISSIONS, expandAdminPermissions } from '@/lib/admin-permissions';
import { trainerAccessMode } from '@/lib/trainer-account';
import { normalizeEmail } from '@/lib/account-rules';

type TabId =
  | 'overview'
  | 'mechanic'
  | 'leads'
  | 'trials'
  | 'enquiries'
  | 'members'
  | 'memberships'
  | 'payments'
  | 'plans'
  | 'offers'
  | 'trainers'
  | 'gallery'
  | 'updates'
  | 'admins'
  | 'audit';

const TABS: { id: TabId; label: string; perm: AdminPermission; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', perm: 'dashboard.view', icon: LayoutDashboard },
  { id: 'mechanic', label: 'Mechanic', perm: 'dashboard.view', icon: Wrench },
  { id: 'leads', label: 'Leads', perm: 'leads.view', icon: Users },
  { id: 'trials', label: 'Trials', perm: 'trials.view', icon: CalendarCheck },
  { id: 'enquiries', label: 'Enquiries', perm: 'enquiries.view', icon: MessageSquare },
  { id: 'members', label: 'Members', perm: 'memberships.view', icon: UserRound },
  { id: 'memberships', label: 'Memberships', perm: 'memberships.view', icon: UserRoundCheck },
  { id: 'payments', label: 'Payments', perm: 'payments.view', icon: CreditCard },
  { id: 'plans', label: 'Plans', perm: 'plans.view', icon: ClipboardList },
  { id: 'offers', label: 'Offers', perm: 'offers.view', icon: BadgePercent },
  { id: 'trainers', label: 'Trainers', perm: 'trainers.view', icon: Dumbbell },
  { id: 'gallery', label: 'Gallery', perm: 'gallery.view', icon: Images },
  { id: 'updates', label: 'Updates', perm: 'updates.view', icon: Megaphone },
  { id: 'admins', label: 'Admins', perm: 'admins.view', icon: ShieldCheck },
  { id: 'audit', label: 'Audit log', perm: 'audit.view', icon: ScrollText },
];

const LEAD_STATUSES = ['new', 'contacted', 'trial_booked', 'trial_attended', 'checkout_started', 'paid', 'active', 'expiring', 'renewed', 'lapsed', 'closed'];
const TRIAL_STATUSES = ['requested', 'confirmed', 'attended', 'cancelled'];
const TRIAL_FLAGS = ['none', 'requested', 'scheduled', 'attended', 'cancelled'];
const ENQUIRY_STATUSES = ['new', 'in_progress', 'resolved', 'closed'];

const EXPORT_CATALOGUE: { type: string; view: AdminPermission; label: string }[] = [
  { type: 'leads', view: 'leads.view', label: 'Leads' },
  { type: 'trials', view: 'trials.view', label: 'Trials' },
  { type: 'enquiries', view: 'enquiries.view', label: 'Enquiries' },
  { type: 'members', view: 'memberships.view', label: 'Members' },
  { type: 'memberships', view: 'memberships.view', label: 'Memberships' },
  { type: 'payments', view: 'payments.view', label: 'Payments' },
  { type: 'plans', view: 'plans.view', label: 'Plans' },
  { type: 'offers', view: 'offers.view', label: 'Offers' },
  { type: 'trainers', view: 'trainers.view', label: 'Trainers' },
  { type: 'gallery', view: 'gallery.view', label: 'Gallery' },
  { type: 'updates', view: 'updates.view', label: 'Updates' },
  { type: 'admins', view: 'admins.view', label: 'Admins' },
  { type: 'audit', view: 'audit.view', label: 'Audit log' },
];

const inputCls = 'field !py-2 !text-sm';

function fmtWhen(v: unknown): string {
  if (!v) return '—';
  return String(v).slice(0, 16).replace('T', ' ');
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export default function AdminClient({ supabaseConfigured }: { supabaseConfigured: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminInfo | null>(null);
  const [booting, setBooting] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(false);
  const [dataset, setDataset] = useState<{ resource: string; payload: any } | null>(null);
  const [msg, setMsg] = useState('');
  const [rowBusy, setRowBusy] = useState('');
  const [offlineOpen, setOfflineOpen] = useState(false);
  /** Latest Mechanic run shown as a dashboard-wide alert banner (attention / failed / fixed). */
  const [mechanicAlert, setMechanicAlert] = useState<MechanicRun | null>(null);
  const [mechanicAlertDismissed, setMechanicAlertDismissed] = useState<string>('');
  const [mechanicAlertTick, setMechanicAlertTick] = useState(0);
  /** Current session (access + refresh token). Kept in a ref so timers/fetches never read a stale value. */
  const sessionRef = useRef<AdminSession | null>(null);
  /** In-flight token refresh, shared by concurrent callers (API 401 retry, timer, tab wake-up). */
  const refreshInFlight = useRef<Promise<AdminSession | null> | null>(null);
  /** Bumped on every sign-in / sign-out so an in-flight refresh from an old session can't sign the user back in. */
  const sessionEpoch = useRef(0);
  /** Bumped on every dataset load so a slow response from a previous tab can't overwrite the current tab. */
  const loadSeq = useRef(0);

  const can = useCallback(
    (perm: AdminPermission) => Boolean(admin && (admin.is_super_admin || admin.permissions.includes(perm))),
    [admin],
  );
  const visibleTabs = useMemo(
    () => TABS.filter((t) => Boolean(admin && (admin.is_super_admin || admin.permissions.includes(t.perm)))),
    [admin],
  );
  const effectiveTab = useMemo<TabId | null>(() => {
    if (!admin) return null;
    if (visibleTabs.some((t) => t.id === tab)) return tab;
    return visibleTabs[0]?.id ?? null;
  }, [admin, tab, visibleTabs]);

  const fetchMe = useCallback(async (t: string): Promise<{ admin: AdminInfo | null; status: number | null }> => {
    try {
      const res = await fetch('/api/admin/me', { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; admin?: AdminInfo };
      if (!res.ok || !out.ok || !out.admin) return { admin: null, status: res.status };
      return { admin: out.admin, status: res.status };
    } catch {
      return { admin: null, status: null };
    }
  }, []);

  /** Clears local session state and storage without any network call. */
  const resetToSignIn = useCallback((message = '') => {
    sessionEpoch.current += 1;
    loadSeq.current += 1;
    sessionRef.current = null;
    refreshInFlight.current = null;
    clearStoredAdminSession();
    setToken(null);
    setAdmin(null);
    setDataset(null);
    setMsg('');
    setError('');
    setNotice(message);
  }, []);

  const clearSession = useCallback(
    (message = '') => {
      const active = sessionRef.current;
      const stored = readStoredAdminSession();
      // Another tab may have rotated the refresh token already: revoke the newest copy of this session.
      const sameScope = Boolean(active && stored && stored.remember === active.remember && stored.refresh_token);
      const latest = sameScope && stored && stored.expires_at >= active!.expires_at ? stored : active ?? stored;
      resetToSignIn(message);
      try {
        if (latest?.refresh_token) {
          // Throwaway client + scope "local": revokes only this session and can never touch a newer sign-in.
          void revokeBrowserSession(latest.access_token, latest.refresh_token);
        } else {
          void getBrowserSupabase()?.auth.signOut({ scope: 'local' });
        }
      } catch {
        /* ignore */
      }
    },
    [resetToSignIn],
  );

  /** Uses the refresh token to get a fresh access token and stores the rotated pair. */
  const refreshAccessToken = useCallback((): Promise<AdminSession | null> => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const epoch = sessionEpoch.current;
    const run = (async (): Promise<AdminSession | null> => {
      const current = sessionRef.current ?? readStoredAdminSession();
      if (!current?.refresh_token) return null;
      const supabase = getBrowserSupabase();
      if (!supabase) return null;
      // Another tab may already have rotated the refresh token: prefer the newest stored copy.
      const stored = readStoredAdminSession();
      const sameScope = Boolean(stored && stored.remember === current.remember && stored.refresh_token);
      if (sameScope && stored && !isSessionExpiring(stored) && stored.expires_at >= current.expires_at) {
        if (stored.access_token !== current.access_token) {
          sessionEpoch.current += 1;
          sessionRef.current = stored;
          setToken(stored.access_token);
          return stored;
        }
        return current;
      }
      const candidate = sameScope && stored && stored.expires_at > current.expires_at ? stored : current;
      try {
        const { data, error } = await supabase.auth.refreshSession({ refresh_token: candidate.refresh_token });
        if (epoch !== sessionEpoch.current) return null; // signed out or signed in again while refreshing
        if (error || !data.session?.access_token) {
          // The token may have been rotated by another tab between our read and this call.
          const after = readStoredAdminSession();
          if (
            after &&
            after.remember === candidate.remember &&
            after.refresh_token &&
            after.access_token !== candidate.access_token &&
            !isSessionExpiring(after)
          ) {
            sessionRef.current = after;
            setToken(after.access_token);
            return after;
          }
          return null;
        }
        const next: AdminSession = {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token || candidate.refresh_token,
          expires_at: data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
          remember: candidate.remember,
        };
        writeStoredAdminSession(next);
        sessionRef.current = next;
        setToken(next.access_token);
        return next;
      } catch {
        return null;
      }
    })();
    refreshInFlight.current = run;
    void run.then(() => {
      if (refreshInFlight.current === run) refreshInFlight.current = null;
    });
    return run;
  }, []);

  /** Returns a usable access token, refreshing it first when it is about to expire. */
  const getValidToken = useCallback(async (): Promise<string | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    if (!isSessionExpiring(current)) return current.access_token;
    if (current.refresh_token) {
      const next = await refreshAccessToken();
      if (next) return next.access_token;
    }
    if (!current.expires_at) return current.access_token; // legacy token: let the server decide
    return current.expires_at * 1000 > Date.now() + 5000 ? current.access_token : null;
  }, [refreshAccessToken]);

  const load = useCallback(
    async (resource: string, t: string | null = token) => {
      if (!t) return;
      const seq = ++loadSeq.current;
      setLoading(true);
      setError('');
      try {
        const request = (tok: string) =>
          fetch(`/api/admin/${resource}`, { headers: { Authorization: `Bearer ${tok}` }, cache: 'no-store' });
        const tok = (await getValidToken()) ?? t;
        let res = await request(tok);
        if (res.status === 401) {
          const next = await refreshAccessToken();
          if (next) res = await request(next.access_token);
        }
        const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & Record<string, any>;
        if (seq !== loadSeq.current) return; // a newer tab load superseded this one
        if (!res.ok || !out.ok) {
          if (res.status === 401) {
            clearSession('Your admin session expired. Please sign in again.');
            return;
          }
          setError(out.error || 'Could not load admin data.');
          return;
        }
        setDataset({ resource, payload: out });
      } catch {
        if (seq === loadSeq.current) setError('Network error while loading admin data.');
      } finally {
        if (seq === loadSeq.current) setLoading(false);
      }
    },
    [clearSession, getValidToken, refreshAccessToken, token],
  );

  // Row loader for the Overview export list preview tables (permission-checked server-side).
  const loadExportRows = useCallback(
    async (resource: string): Promise<{ rows?: Row[]; error?: string }> => {
      if (!token) return { error: 'Not signed in.' };
      try {
        const request = (tok: string) =>
          fetch(`/api/admin/${resource}`, { headers: { Authorization: `Bearer ${tok}` }, cache: 'no-store' });
        const tok = (await getValidToken()) ?? token;
        let res = await request(tok);
        if (res.status === 401) {
          const next = await refreshAccessToken();
          if (next) res = await request(next.access_token);
        }
        const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; rows?: Row[] };
        if (!res.ok || !out.ok) {
          if (res.status === 401) {
            clearSession('Your admin session expired. Please sign in again.');
            return { error: 'Your admin session expired. Please sign in again.' };
          }
          return { error: out.error || 'Could not load data.' };
        }
        return { rows: Array.isArray(out.rows) ? out.rows : [] };
      } catch {
        return { error: 'Network error while loading data.' };
      }
    },
    [clearSession, getValidToken, refreshAccessToken, token],
  );

  // Restore a saved session on first load: kept sessions (localStorage) survive browser restarts,
  // per-tab sessions (sessionStorage) survive reloads in the same tab.
  useEffect(() => {
    setRemember(readRememberPreference());
    let active = true;
    (async () => {
      const stored = readStoredAdminSession();
      if (!stored) {
        if (active) setBooting(false);
        return;
      }
      const offline = () => {
        if (!active) return;
        // Keep the saved session for the next attempt; do not sign the admin out on a network hiccup.
        sessionRef.current = null;
        setToken(null);
        setAdmin(null);
        setNotice('Could not reach the server to restore your admin session. Check your connection and reload.');
        setBooting(false);
      };
      if (!isSessionExpiring(stored)) {
        const me = await fetchMe(stored.access_token);
        if (me.admin) {
          if (!active) return;
          sessionRef.current = stored;
          setToken(stored.access_token);
          setAdmin(me.admin);
          setBooting(false);
          return;
        }
        if (me.status === null) {
          offline();
          return;
        }
      }
      if (stored.refresh_token) {
        sessionRef.current = stored;
        const next = await refreshAccessToken();
        if (next) {
          const me = await fetchMe(next.access_token);
          if (me.admin) {
            if (!active) return;
            setToken(next.access_token);
            setAdmin(me.admin);
            setBooting(false);
            return;
          }
          if (me.status === null) {
            offline();
            return;
          }
        }
      }
      if (!active) return;
      resetToSignIn('Your saved admin session has expired. Please sign in again.');
      setBooting(false);
    })();
    return () => {
      active = false;
    };
  }, [fetchMe, refreshAccessToken, resetToSignIn]);

  // Refresh the access token shortly before it expires while the admin panel is open.
  useEffect(() => {
    if (!token || !admin) return;
    let cancelled = false;
    let timer = 0;
    const schedule = () => {
      const current = sessionRef.current;
      if (cancelled || !current?.refresh_token || !current.expires_at) return;
      const delay = Math.max(10_000, (current.expires_at - ADMIN_SESSION_SKEW_SEC) * 1000 - Date.now());
      timer = window.setTimeout(async () => {
        const next = await refreshAccessToken();
        if (cancelled) return;
        // A successful refresh changes the token, which re-runs this effect with the new expiry.
        // On failure (e.g. offline) retry later; API calls still fall back to the 401 retry path.
        if (!next) timer = window.setTimeout(schedule, 60_000);
      }, Math.min(delay, 2_147_000_000));
    };
    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [token, admin, refreshAccessToken]);

  // When the tab wakes from sleep / background / offline, refresh immediately if the token is due.
  useEffect(() => {
    if (!token || !admin) return;
    const onWake = () => {
      if (document.visibilityState === 'hidden') return;
      const current = sessionRef.current;
      if (current?.refresh_token && isSessionExpiring(current)) void refreshAccessToken();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [token, admin, refreshAccessToken]);

  // Keep tabs in sync when a "keep me signed in" session is signed out or replaced in another tab.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== window.localStorage || e.key !== ADMIN_SESSION_KEY) return;
      const current = sessionRef.current;
      if (!current) return;
      const stored = readStoredAdminSession();
      if (!stored) {
        resetToSignIn('You were signed out in another tab.');
        return;
      }
      if (!current.remember || !stored.remember || stored.access_token === current.access_token) return;
      sessionEpoch.current += 1; // supersede any in-flight refresh of the old session
      sessionRef.current = stored;
      setToken(stored.access_token);
      void (async () => {
        let session: AdminSession | null = stored;
        if (isSessionExpiring(stored) && stored.refresh_token) session = await refreshAccessToken();
        if (!session) return;
        const me = await fetchMe(session.access_token);
        if (me.admin && sessionRef.current?.access_token === session.access_token) setAdmin(me.admin);
      })();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [fetchMe, refreshAccessToken, resetToSignIn]);

  useEffect(() => {
    if (effectiveTab && effectiveTab !== tab) setTab(effectiveTab);
  }, [effectiveTab, tab]);

  useEffect(() => {
    if (token && admin && effectiveTab) void load(effectiveTab);
  }, [effectiveTab, token, admin, load]);

  // Dashboard-wide Mechanic alert: fetch the latest run whenever a dashboard-view admin is signed in.
  useEffect(() => {
    if (!token || !admin || !can('dashboard.view')) {
      setMechanicAlert(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/mechanic', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        const out = (await res.json().catch(() => ({}))) as { ok?: boolean; latest?: { run?: MechanicRun } | null };
        if (cancelled || !res.ok || !out.ok) return;
        setMechanicAlert(out.latest?.run ?? null);
      } catch {
        /* banner is best-effort; the Mechanic tab still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, admin, can, mechanicAlertTick]);

  // The T3 Guide can ask the admin panel to switch tabs after navigating to /admin (admin mode only).
  useEffect(() => {
    if (!admin) return;
    const onGuideTab = (event: Event) => {
      const wanted = (event as CustomEvent<{ tab?: string }>).detail?.tab;
      if (!wanted) return;
      const target = TABS.find((t) => t.id === wanted);
      if (target && (admin.is_super_admin || admin.permissions.includes(target.perm))) {
        setMsg('');
        setError('');
        setTab(target.id);
      }
    };
    window.addEventListener('t3-guide:admin-tab', onGuideTab);
    return () => window.removeEventListener('t3-guide:admin-tab', onGuideTab);
  }, [admin]);

  async function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError('Supabase auth is not configured on this deployment.');
      return;
    }
    const normalizedEmail = normalizeAdminEmail(email.trim());
    setEmail(normalizedEmail);
    setBusy(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
      if (authError || !auth.session) {
        if (authError?.status === 429) setError('Too many sign-in attempts. Please wait a minute and try again.');
        else setError(authError?.message || 'Could not sign in.');
        return;
      }
      // Confirm the account actually has the admin role before showing anything.
      const me = await fetchMe(auth.session.access_token);
      if (!me.admin) {
        setError(me.status === null ? 'Network error. Please try again.' : 'This account does not have admin access.');
        void revokeBrowserSession(auth.session.access_token, auth.session.refresh_token || '');
        return;
      }
      const session: AdminSession = {
        access_token: auth.session.access_token,
        refresh_token: auth.session.refresh_token || '',
        expires_at: auth.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
        remember,
      };
      sessionEpoch.current += 1;
      loadSeq.current += 1;
      refreshInFlight.current = null;
      writeRememberPreference(remember);
      writeStoredAdminSession(session);
      sessionRef.current = session;
      setPassword('');
      setToken(session.access_token);
      setAdmin(me.admin);
      setTab('overview');
      setDataset(null);
      setMsg('');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function refreshMe() {
    if (!token) return;
    const tok = (await getValidToken()) ?? token;
    const me = await fetchMe(tok);
    if (me.admin) setAdmin(me.admin);
  }

  async function save(resource: string, body: Record<string, unknown>, successMsg?: string): Promise<boolean> {
    if (!token) return false;
    setRowBusy(resource);
    setError('');
    setMsg('');
    try {
      const request = (tok: string) =>
        fetch(`/api/admin/${resource}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
          body: JSON.stringify(body),
        });
      const tok = (await getValidToken()) ?? token;
      let res = await request(tok);
      if (res.status === 401) {
        const next = await refreshAccessToken();
        if (next) res = await request(next.access_token);
      }
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !out.ok) {
        if (res.status === 401) {
          clearSession('Your admin session expired. Please sign in again.');
          return false;
        }
        setError(out.error || 'Could not save.');
        return false;
      }
      // Prefer the server's message (e.g. trainer invite / add-to-admin outcome) unless the tab passes its own.
      setMsg(successMsg || out.message || 'Saved.');
      if (resource === 'admins') void refreshMe();
      await load(resource);
      return true;
    } catch {
      setError('Network error while saving.');
      return false;
    } finally {
      setRowBusy('');
    }
  }

  async function exportCsv(type: string) {
    if (!token) return;
    try {
      const request = (tok: string) => fetch(`/api/admin/export?type=${type}`, { headers: { Authorization: `Bearer ${tok}` } });
      const tok = (await getValidToken()) ?? token;
      let res = await request(tok);
      if (res.status === 401) {
        const next = await refreshAccessToken();
        if (next) res = await request(next.access_token);
      }
      if (!res.ok) {
        if (res.status === 401) {
          clearSession('Your admin session expired. Please sign in again.');
          return;
        }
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

  if (booting) {
    return (
      <div className="card flex items-center gap-3 p-6 text-sm text-muted">
        <Loader2 size={17} className="animate-spin text-volt" aria-hidden /> Checking your admin session…
      </div>
    );
  }

  if (!token || !admin) {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8" data-guide-id="staff-login-card">
        <ShieldCheck size={28} className="text-volt" aria-hidden />
        <p className="kicker mt-3">Admin panel</p>
        <h2 className="display-italic mt-2 text-3xl text-paper">Staff sign in.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Use the admin account created for the gym. Each admin sees only the sections their permissions allow, and every change is logged in the audit trail.
        </p>
        {notice ? (
          <p role="status" className="mt-4 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
            {notice}
          </p>
        ) : null}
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
            <input
              id="ad-email"
              data-guide-id="staff-login-email"
              type="email"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="field lowercase"
              value={email}
              onChange={(e) => setEmail(normalizeAdminEmail(e.target.value))}
            />
            <p className="mt-1.5 text-xs text-muted">Capital letters are converted to lowercase automatically.</p>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ad-pass" className="label !mb-0">
                Password
              </label>
              <Link href="/admin/forgot-password" data-guide-id="staff-login-forgot" className="text-xs font-semibold text-volt underline underline-offset-2 hover:text-volt-2">
                Forgot password?
              </Link>
            </div>
            <input id="ad-pass" data-guide-id="staff-login-password" type="password" required autoComplete="current-password" className="field mt-1.5" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <label htmlFor="ad-remember" className="flex cursor-pointer items-start gap-2.5 text-sm text-paper/90">
            <input
              id="ad-remember"
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-volt"
            />
            <span>
              Keep me signed in
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                Stay signed in on this device after you close the browser. Leave this off on a shared computer.
              </span>
            </span>
          </label>
          {error ? (
            <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
              {error}
            </p>
          ) : null}
          <button type="submit" data-guide-id="staff-login-submit" disabled={busy} className="btn btn-volt w-full disabled:opacity-70">
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null} {busy ? 'Signing in…' : 'Sign in to admin'}
          </button>
        </form>
        <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
          New admin? An existing admin must add your email first. Then{' '}
          <Link href="/admin/signup" className="font-semibold text-volt underline underline-offset-2">
            create your admin password
          </Link>
          .
        </p>
      </div>
    );
  }

  const data = dataset && dataset.resource === effectiveTab ? dataset.payload : null;
  const exportItems: ExportItem[] = can('exports.download')
    ? EXPORT_CATALOGUE.filter((c) => can(c.view)).map((c) => ({ type: c.type, label: c.label }))
    : [];

  const showMechanicAlert =
    mechanicAlert &&
    ['attention', 'failed', 'fixed'].includes(mechanicAlert.status) &&
    mechanicAlert.id !== mechanicAlertDismissed;

  return (
    <div className="space-y-5" data-guide-id="admin-panel">
      <div className="flex flex-wrap items-center justify-between gap-3" data-guide-id="admin-header">
        <div className="flex items-center gap-2.5">
          {admin.photo_url ? (
            <img
              src={admin.photo_url}
              alt={`${admin.name || 'Admin'} profile photo`}
              data-guide-id="admin-avatar"
              className="h-10 w-10 shrink-0 rounded-full border border-volt/40 object-cover"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-volt/40 bg-volt/10 text-volt">
              <ShieldCheck size={17} aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold leading-tight text-paper">
              {admin.name || 'Admin'}
              {admin.is_super_admin ? (
                <span className="rounded-full border border-volt/50 bg-volt/10 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-volt">Super admin</span>
              ) : (
                <span className="rounded-full border border-line px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-muted">Staff admin</span>
              )}
            </p>
            <p className="truncate text-xs text-muted">{admin.email}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => effectiveTab && void load(effectiveTab)} disabled={loading} className="btn btn-ghost px-4 py-2 text-sm">
            {loading ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RefreshCw size={15} aria-hidden />} Refresh
          </button>
          <button type="button" onClick={() => clearSession()} className="btn btn-ghost px-4 py-2 text-sm">
            <LogOut size={15} aria-hidden /> Sign out
          </button>
        </div>
      </div>

      {showMechanicAlert && mechanicAlert ? (
        <div
          role="alert"
          data-guide-id="admin-mechanic-alert"
          className={`flex flex-wrap items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm ${
            mechanicAlert.status === 'fixed'
              ? 'border-sky-400/40 bg-sky-400/[0.07]'
              : mechanicAlert.status === 'failed'
                ? 'border-red-500/45 bg-red-500/[0.08]'
                : 'border-orange/45 bg-orange/[0.08]'
          }`}
        >
          <span
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
              mechanicAlert.status === 'fixed'
                ? 'border-sky-400/45 text-sky-300'
                : mechanicAlert.status === 'failed'
                  ? 'border-red-500/45 text-red-300'
                  : 'border-orange/50 text-orange'
            }`}
          >
            {mechanicAlert.status === 'fixed' ? <CheckCircle2 size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-paper">
              {mechanicAlert.status === 'fixed' ? 'Mechanic fixed an issue' : mechanicAlert.status === 'failed' ? 'Mechanic check failed' : 'Mechanic needs your attention'}: {mechanicAlert.headline}
            </p>
            <p className="mt-0.5 leading-relaxed text-muted">{mechanicAlert.summary}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {visibleTabs.some((t) => t.id === 'mechanic') ? (
              <button
                type="button"
                onClick={() => {
                  setMsg('');
                  setError('');
                  setTab('mechanic');
                }}
                className="btn btn-volt px-3 py-1.5 text-xs"
              >
                <Activity size={13} aria-hidden /> View details
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setMechanicAlertDismissed(mechanicAlert.id || 'dismissed')}
              aria-label="Dismiss Mechanic alert"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-volt/50 hover:text-volt"
            >
              <X size={14} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}

      <nav aria-label="Admin workspace" className="overflow-hidden rounded-2xl border border-line bg-ink/40">
        <div
          data-guide-id="admin-external-links"
          className="flex flex-col gap-2 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
        >
          <span className="shrink-0 text-[0.65rem] font-bold uppercase tracking-wider text-muted">Project dashboards</span>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {ADMIN_EXTERNAL_LINKS.map((link) => (
              <a
                key={link.key}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${link.label}: ${link.url}`}
                aria-label={`Open ${link.label} (${link.hint}) in a new tab`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-ink/50 px-3 text-xs font-bold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt"
              >
                {link.label}
                <ExternalLink size={13} aria-hidden />
              </a>
            ))}
          </div>
        </div>
        {visibleTabs.length ? (
          <div aria-label="Admin sections" data-guide-id="admin-tabs" className="grid grid-cols-2 gap-1.5 p-3 sm:grid-cols-3 lg:grid-cols-5">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const current = effectiveTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-guide-id={`admin-tab-${t.id}`}
                  onClick={() => {
                    setMsg('');
                    setError('');
                    setTab(t.id);
                  }}
                  aria-current={current ? 'page' : undefined}
                  className={`inline-flex h-10 w-full items-center justify-start gap-2 rounded-xl border px-3 text-sm font-bold transition-colors ${
                    current
                      ? 'border-volt bg-volt text-ink shadow-[0_0_0_1px_rgba(204,255,0,0.25)]'
                      : 'border-line bg-ink/50 text-paper/80 hover:border-volt/50 hover:text-paper'
                  }`}
                >
                  <Icon size={15} className="shrink-0" aria-hidden />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </nav>

      {msg ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
          <CheckCircle2 size={16} className="shrink-0 text-volt" aria-hidden /> {msg}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {error}
        </p>
      ) : null}

      {!effectiveTab ? (
        <div className="card p-6 text-sm text-muted">
          Your admin account has no sections enabled yet. Ask a super admin to tick the sections you need under <span className="text-paper">Admins</span>.
        </div>
      ) : null}

      {effectiveTab && loading && !data ? (
        <div className="card flex items-center gap-3 p-6 text-sm text-muted">
          <Loader2 size={17} className="animate-spin text-volt" aria-hidden /> Loading…
        </div>
      ) : null}

      <div data-guide-id={effectiveTab ? `admin-section-${effectiveTab}` : 'admin-section-none'} className="space-y-5">
      {data && effectiveTab === 'overview' ? (
        <Overview data={data} onExport={exportCsv} exportItems={exportItems} loadRows={loadExportRows} />
      ) : null}
      {data && effectiveTab === 'mechanic' ? (
        <MechanicTab
          data={data as MechanicDashboardResponse}
          token={token}
          onUpdated={(dashboard, message) => {
            setDataset({ resource: 'mechanic', payload: dashboard });
            setMsg(message);
            setMechanicAlert(dashboard.latest?.run ?? null);
            setMechanicAlertTick((v) => v + 1);
          }}
        />
      ) : null}
      {data && effectiveTab === 'leads' ? <LeadsTab rows={data.rows || []} canEdit={can('leads.edit')} canExport={can('exports.download')} onSave={(b, m) => save('leads', b, m)} /> : null}
      {data && effectiveTab === 'trials' ? <TrialsTab rows={data.rows || []} canEdit={can('trials.edit')} canExport={can('exports.download')} onSave={(b, m) => save('trials', b, m)} /> : null}
      {data && effectiveTab === 'enquiries' ? <EnquiriesTab rows={data.rows || []} canEdit={can('enquiries.edit')} canExport={can('exports.download')} onSave={(b, m) => save('enquiries', b, m)} /> : null}
      {data && effectiveTab === 'members' ? (
        <MembersTab
          rows={data.rows || []}
          canManage={can('memberships.manage')}
          canExport={can('exports.download')}
          token={token}
          onSave={(b, m) => save('members', b, m)}
          busy={rowBusy === 'members'}
        />
      ) : null}
      {data && effectiveTab === 'memberships' ? (
        <MembershipsTab
          rows={data.rows || []}
          canManage={can('memberships.manage')}
          canRefund={can('payments.refund')}
          canExport={can('exports.download')}
          onSave={(b, m) => save('memberships', b, m)}
          busy={rowBusy === 'memberships'}
        />
      ) : null}
      {data && effectiveTab === 'payments' ? (
        <PaymentsTab
          rows={data.rows || []}
          canExport={can('exports.download')}
          canManage={can('payments.manage')}
          onCreate={() => setOfflineOpen(true)}
        />
      ) : null}
      {data && effectiveTab === 'plans' ? <PlansTab rows={data.rows || []} canEdit={can('plans.edit')} canExport={can('exports.download')} onSave={(b, m) => save('plans', b, m)} /> : null}
      {data && effectiveTab === 'offers' ? <OffersTab rows={data.rows || []} canEdit={can('offers.edit')} canExport={can('exports.download')} onSave={(b, m) => save('offers', b, m)} /> : null}
      {data && effectiveTab === 'trainers' ? (
        <TrainersTab
          rows={data.rows || []}
          canEdit={can('trainers.edit')}
          canExport={can('exports.download')}
          token={token}
          onSave={(b, m) => save('trainers', b, m)}
          canManageAdmins={can('admins.manage')}
          adminIsSuper={admin.is_super_admin}
          adminPerms={admin.permissions}
        />
      ) : null}
      {data && effectiveTab === 'gallery' ? (
        <GalleryTab rows={data.rows || []} canEdit={can('gallery.edit')} canExport={can('exports.download')} token={token} onSave={(b, m) => save('gallery', b, m)} />
      ) : null}
      {data && effectiveTab === 'updates' ? (
        <UpdatesTab rows={data.rows || []} canEdit={can('updates.edit')} canExport={can('exports.download')} token={token} onSave={(b, m) => save('updates', b, m)} />
      ) : null}
      {data && effectiveTab === 'admins' ? (
        <AdminsTab rows={data.rows || []} me={data.me || { id: admin.id, is_super_admin: admin.is_super_admin }} canManage={can('admins.manage')} canExport={can('exports.download')} onSave={(b, m) => save('admins', b, m)} />
      ) : null}
      {data && effectiveTab === 'audit' ? <AuditTab logs={data.rows || []} webhooks={data.webhooks || []} canExport={can('exports.download')} /> : null}
      {offlineOpen ? (
        <OfflinePaymentModal
          token={token}
          onClose={() => setOfflineOpen(false)}
          onSave={(b, m) => save('payments', b, m)}
        />
      ) : null}
      </div>
    </div>
  );
}

/* ────────────────────────── shared bits ────────────────────────── */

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

function StatusPill({ value }: { value: unknown }) {
  const s = String(value ?? '');
  if (!s) return <span className="text-muted">—</span>;
  const good = /^(active|paid|captured|attended|verified|resolved|confirmed|live)$/i.test(s);
  const bad = /(cancel|fail|refund|expire|lapsed|closed)/i.test(s);
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold capitalize tracking-wide ${
        good ? 'border-volt/45 bg-volt/10 text-volt' : bad ? 'border-orange/45 bg-orange/10 text-orange' : 'border-line text-paper/80'
      }`}
    >
      {s.replace(/_/g, ' ')}
    </span>
  );
}

function EditButton({ onClick, label = 'Edit' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt"
    >
      <Pencil size={12} aria-hidden /> {label}
    </button>
  );
}

function ReadOnlyHint({ what }: { what: string }) {
  return <p className="mt-3 text-xs text-muted">Your admin account can view {what} but not change them.</p>;
}

/* ────────────────────────── overview ────────────────────────── */

function Overview({
  data,
  onExport,
  exportItems,
  loadRows,
}: {
  data: any;
  onExport: (type: string) => void | Promise<void>;
  exportItems: ExportItem[];
  loadRows: (resource: string) => Promise<{ rows?: Row[]; error?: string }>;
}) {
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
      <div data-guide-id="admin-export">
        <Panel title="Export data (CSV)">
          {exportItems.length ? (
            <ExportList items={exportItems} onExport={onExport} loadRows={loadRows} />
          ) : (
            <p className="text-sm text-muted">CSV export is not enabled for your admin account.</p>
          )}
          <p className="mt-4 text-sm text-muted">
            Config: payments <span className="font-semibold text-paper">{data.config?.paymentsMode}</span> · database{' '}
            <span className="font-semibold text-paper">{data.config?.database ? 'connected' : 'not set'}</span> · Meta Pixel{' '}
            <span className="font-semibold text-paper">{data.config?.meta?.pixel ? 'configured' : 'off'}</span> · Meta CAPI{' '}
            <span className="font-semibold text-paper">{data.config?.meta?.capi ? 'configured' : 'off'}</span>
          </p>
        </Panel>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Recent leads">
          <SimpleTable rows={data.recent_leads || []} cols={['created_at', 'name', 'phone', 'source', 'status']} empty="No leads yet." />
        </Panel>
        <Panel title="Recent payments">
          <SimpleTable rows={data.recent_payments || []} cols={['created_at', 'member_name', 'amount_inr', 'status', 'gateway']} empty="No payments yet." />
        </Panel>
      </div>
    </div>
  );
}

function SimpleTable({ rows, cols, empty = 'Nothing here yet.' }: { rows: Row[]; cols: string[]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[460px] border-collapse">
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
                      : String(r[c]).slice(0, 120)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ────────────────────────── leads / trials / enquiries ────────────────────────── */

function LeadsTab({ rows, canEdit, canExport, onSave }: { rows: Row[]; canEdit: boolean; canExport: boolean; onSave: TabSave }) {
  const [edit, setEdit] = useState<Row | null>(null);
  const columns: DataColumn<Row>[] = [
    { key: 'created_at', label: 'When', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
    { key: 'name', label: 'Name', render: (r) => <span className="font-semibold text-paper">{r.name}</span> },
    {
      key: 'phone',
      label: 'Phone',
      render: (r) => (
        <a href={`tel:${r.phone}`} className="whitespace-nowrap text-volt underline underline-offset-2">
          {r.phone}
        </a>
      ),
    },
    { key: 'email', label: 'Email', hideByDefault: true },
    { key: 'goal', label: 'Goal', render: (r) => r.goal || <span className="text-muted">—</span> },
    { key: 'source', label: 'Source' },
    {
      key: 'utm_source',
      label: 'UTM',
      exportValue: (r) => [r.utm_source, r.utm_medium, r.utm_campaign].filter(Boolean).join(' / '),
      get: (r) => [r.utm_source, r.utm_medium, r.utm_campaign].filter(Boolean).join(' / '),
      render: (r) =>
        r.utm_source || r.utm_campaign ? (
          <span className="text-xs text-muted">{[r.utm_source, r.utm_medium, r.utm_campaign].filter(Boolean).join(' / ')}</span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'status', label: 'Status', render: (r) => <StatusPill value={r.status} /> },
    { key: 'trial_status', label: 'Trial', render: (r) => <span className="capitalize">{String(r.trial_status || 'none').replace(/_/g, ' ')}</span> },
    {
      key: 'notes',
      label: 'Notes',
      render: (r) =>
        r.notes ? (
          <span className="line-clamp-3 block max-w-[220px] whitespace-pre-wrap break-words text-xs" title={r.notes}>
            {r.notes}
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'consent', label: 'Consent', hideByDefault: true },
    { key: 'utm_medium', label: 'UTM medium', hideByDefault: true },
    { key: 'utm_campaign', label: 'UTM campaign', hideByDefault: true },
    { key: 'fbclid', label: 'fbclid', hideByDefault: true },
  ];
  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Leads"
        subtitle="Every membership / trial enquiry captured on the website."
        empty="No leads yet."
        exportName="leads"
        canExport={canExport || canEdit}
        actions={canEdit ? (r) => <EditButton onClick={() => setEdit(r)} /> : undefined}
      />
      {!canEdit ? <ReadOnlyHint what="leads" /> : null}
      {edit ? (
        <LeadEditor
          row={edit}
          onClose={() => setEdit(null)}
          onSave={async (body) => {
            const ok = await onSave(body, 'Lead updated.');
            if (ok) setEdit(null);
          }}
        />
      ) : null}
    </>
  );
}

function LeadEditor({ row, onClose, onSave }: { row: Row; onClose: () => void; onSave: (body: Row) => Promise<void> }) {
  const [status, setStatus] = useState(row.status || 'new');
  const [trial, setTrial] = useState(row.trial_status || 'none');
  const [notes, setNotes] = useState(row.notes || '');
  const [saving, setSaving] = useState(false);
  return (
    <AdminModal
      title={`Lead — ${row.name || 'Unnamed'}`}
      subtitle={`${row.phone || ''}${row.email ? ` · ${row.email}` : ''} · received ${fmtWhen(row.created_at)}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onSave({ id: row.id, status, trial_status: trial, notes });
              setSaving(false);
            }}
            className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save lead'}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className="grid gap-3 rounded-xl border border-line bg-ink/40 p-3 text-xs text-muted sm:grid-cols-2">
          <p>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wider">Goal</span>
            <span className="text-paper/90">{row.goal || '—'}</span>
          </p>
          <p>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wider">Source</span>
            <span className="text-paper/90">
              {row.source || '—'}
              {row.utm_source ? ` · ${row.utm_source}` : ''}
              {row.utm_campaign ? ` / ${row.utm_campaign}` : ''}
            </span>
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="lead-status">
              Lead status
            </label>
            <select id="lead-status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="lead-trial">
              Trial status
            </label>
            <select id="lead-trial" value={trial} onChange={(e) => setTrial(e.target.value)} className={inputCls}>
              {TRIAL_FLAGS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="lead-notes">
            Internal notes
          </label>
          <textarea id="lead-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} resize-y`} placeholder="Call summary, follow-up date…" />
        </div>
      </div>
    </AdminModal>
  );
}

function TrialsTab({ rows, canEdit, canExport, onSave }: { rows: Row[]; canEdit: boolean; canExport: boolean; onSave: TabSave }) {
  const [edit, setEdit] = useState<Row | null>(null);
  const columns: DataColumn<Row>[] = [
    { key: 'created_at', label: 'Requested', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
    { key: 'name', label: 'Name', render: (r) => <span className="font-semibold text-paper">{r.name}</span> },
    {
      key: 'phone',
      label: 'Phone',
      render: (r) => (
        <a href={`tel:${r.phone}`} className="whitespace-nowrap text-volt underline underline-offset-2">
          {r.phone}
        </a>
      ),
    },
    { key: 'email', label: 'Email', hideByDefault: true },
    { key: 'preferred_date', label: 'Preferred date', render: (r) => r.preferred_date || <span className="text-muted">Any day</span> },
    { key: 'preferred_slot', label: 'Slot', render: (r) => r.preferred_slot || <span className="text-muted">Any</span> },
    { key: 'interest', label: 'Interest', render: (r) => r.interest || <span className="text-muted">—</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusPill value={r.status} /> },
    {
      key: 'notes',
      label: 'Notes',
      render: (r) =>
        r.notes ? (
          <span className="line-clamp-3 block max-w-[220px] whitespace-pre-wrap break-words text-xs" title={r.notes}>
            {r.notes}
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'consent', label: 'Consent', hideByDefault: true },
    { key: 'lead_id', label: 'Lead ID', hideByDefault: true },
  ];
  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Trial requests"
        subtitle="Free-trial enquiries submitted from the website."
        empty="No trial requests yet."
        exportName="trials"
        canExport={canExport || canEdit}
        actions={canEdit ? (r) => <EditButton onClick={() => setEdit(r)} /> : undefined}
      />
      {!canEdit ? <ReadOnlyHint what="trial requests" /> : null}
      {edit ? (
        <TrialEditor
          row={edit}
          onClose={() => setEdit(null)}
          onSave={async (body) => {
            const ok = await onSave(body, 'Trial updated.');
            if (ok) setEdit(null);
          }}
        />
      ) : null}
    </>
  );
}

function TrialEditor({ row, onClose, onSave }: { row: Row; onClose: () => void; onSave: (body: Row) => Promise<void> }) {
  const [status, setStatus] = useState(row.status || 'requested');
  const [notes, setNotes] = useState(row.notes || '');
  const [saving, setSaving] = useState(false);
  return (
    <AdminModal
      title={`Trial — ${row.name || 'Unnamed'}`}
      subtitle={`${row.phone || ''}${row.email ? ` · ${row.email}` : ''} · ${row.preferred_date || 'Any day'} · ${row.preferred_slot || 'any slot'} · ${row.interest || 'general'}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onSave({ id: row.id, status, notes });
              setSaving(false);
            }}
            className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save trial'}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div>
          <label className="label" htmlFor="trial-status">
            Status
          </label>
          <select id="trial-status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
            {TRIAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="trial-notes">
            Notes
          </label>
          <textarea id="trial-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} resize-y`} placeholder="Slot confirmed, attendance notes…" />
        </div>
      </div>
    </AdminModal>
  );
}

function EnquiriesTab({ rows, canEdit, canExport, onSave }: { rows: Row[]; canEdit: boolean; canExport: boolean; onSave: TabSave }) {
  const [edit, setEdit] = useState<Row | null>(null);
  const columns: DataColumn<Row>[] = [
    { key: 'created_at', label: 'When', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
    { key: 'name', label: 'Name', render: (r) => <span className="font-semibold text-paper">{r.name}</span> },
    {
      key: 'phone',
      label: 'Phone',
      render: (r) => (
        <a href={`tel:${r.phone}`} className="whitespace-nowrap text-volt underline underline-offset-2">
          {r.phone}
        </a>
      ),
    },
    { key: 'email', label: 'Email', hideByDefault: true },
    { key: 'topic', label: 'Topic', render: (r) => r.topic || <span className="text-muted">General</span> },
    {
      key: 'message',
      label: 'Message',
      render: (r) => (
        <span className="line-clamp-4 block max-w-[360px] min-w-[200px] whitespace-pre-wrap break-words text-xs leading-relaxed" title={r.message}>
          {r.message}
        </span>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <StatusPill value={r.status} /> },
    { key: 'source', label: 'Source', hideByDefault: true },
    { key: 'consent', label: 'Consent', hideByDefault: true },
  ];
  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Contact enquiries"
        subtitle="Messages sent through the website contact form."
        empty="No enquiries yet."
        exportName="enquiries"
        canExport={canExport || canEdit}
        actions={canEdit ? (r) => <EditButton onClick={() => setEdit(r)} /> : undefined}
      />
      {!canEdit ? <ReadOnlyHint what="enquiries" /> : null}
      {edit ? (
        <EnquiryEditor
          row={edit}
          onClose={() => setEdit(null)}
          onSave={async (body) => {
            const ok = await onSave(body, 'Enquiry updated.');
            if (ok) setEdit(null);
          }}
        />
      ) : null}
    </>
  );
}

function EnquiryEditor({ row, onClose, onSave }: { row: Row; onClose: () => void; onSave: (body: Row) => Promise<void> }) {
  const [status, setStatus] = useState(row.status || 'new');
  const [saving, setSaving] = useState(false);
  return (
    <AdminModal
      title={`Enquiry — ${row.name || 'Unnamed'}`}
      subtitle={`${row.phone || ''}${row.email ? ` · ${row.email}` : ''} · ${row.topic || 'General'} · ${fmtWhen(row.created_at)}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onSave({ id: row.id, status });
              setSaving(false);
            }}
            className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save enquiry'}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className="rounded-xl border border-line bg-ink/40 p-3 text-sm leading-relaxed text-paper/90 whitespace-pre-wrap">{row.message}</div>
        <div>
          <label className="label" htmlFor="enq-status">
            Status
          </label>
          <select id="enq-status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
            {ENQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>
    </AdminModal>
  );
}

/* ────────────────────────── memberships / payments ────────────────────────── */

function MembershipsTab({
  rows,
  canManage,
  canRefund,
  canExport,
  onSave,
  busy,
}: {
  rows: Row[];
  canManage: boolean;
  canRefund: boolean;
  canExport: boolean;
  onSave: TabSave;
  busy: boolean;
}) {
  const columns: DataColumn<Row>[] = [
    {
      key: 'member_name',
      label: 'Member',
      get: (r) => `${r.member_name || ''} ${r.member_phone || ''} ${r.member_email || ''}`,
      exportValue: (r) => r.member_name,
      render: (r) => (
        <div className="min-w-[150px]">
          <p className="font-semibold text-paper">{r.member_name}</p>
          <a href={`tel:${r.member_phone}`} className="text-xs text-volt underline underline-offset-2">
            {r.member_phone}
          </a>
          {r.member_email ? <div className="text-xs text-muted">{r.member_email}</div> : null}
        </div>
      ),
    },
    { key: 'plan_name', label: 'Plan', render: (r) => (
      <div>
        <span>{r.plan_name || <span className="text-muted">—</span>}</span>
        {r.requested_plan_name ? <div className="text-[0.68rem] text-orange">Requested: {r.requested_plan_name}</div> : null}
      </div>
    ) },
    { key: 'status', label: 'Status', render: (r) => <StatusPill value={r.status} /> },
    { key: 'start_date', label: 'Start', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{r.start_date || '—'}</span> },
    { key: 'expiry_date', label: 'Expiry', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{r.expiry_date || '—'}</span> },
    {
      key: 'price_paid_inr',
      label: 'Paid',
      align: 'right',
      render: (r) => (r.price_paid_inr !== null && r.price_paid_inr !== undefined ? <span className="font-semibold">{formatINR(r.price_paid_inr)}</span> : <span className="text-muted">—</span>),
    },
    { key: 'auto_renew', label: 'Auto-renew', hideByDefault: true },
    { key: 'last_payment_status', label: 'Last payment', render: (r) => (r.last_payment_status ? <StatusPill value={r.last_payment_status} /> : <span className="text-muted">—</span>) },
    { key: 'member_email', label: 'Email', hideByDefault: true },
    { key: 'plan_slug', label: 'Plan slug', hideByDefault: true },
    { key: 'created_at', label: 'Joined', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
  ];
  const showActions = canManage || canRefund;
  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Memberships"
        subtitle="Members and their plans. Activate, expire, cancel or refund from the actions column."
        empty="No memberships yet."
        exportName="memberships"
        canExport={canExport || canManage || canRefund}
        actions={
          showActions
            ? (r) => {
                const status = String(r.status || '');
                const closed = ['expired', 'refunded', 'cancelled'].includes(status);
                return (
                  <>
                    {canManage && status !== 'active' ? (
                      <button type="button" disabled={busy} onClick={() => void onSave({ id: r.id, action: 'activate' }, 'Membership activated.')} className="btn btn-ghost !px-2.5 !py-1 !text-xs disabled:opacity-60">
                        Activate
                      </button>
                    ) : null}
                    {canManage && status === 'active' ? (
                      <button type="button" disabled={busy} onClick={() => void onSave({ id: r.id, action: 'mark_expiring' }, 'Membership marked expiring.')} className="btn btn-ghost !px-2.5 !py-1 !text-xs disabled:opacity-60">
                        Expiring
                      </button>
                    ) : null}
                    {canManage && !closed ? (
                      <>
                        <button type="button" disabled={busy} onClick={() => void onSave({ id: r.id, action: 'expire' }, 'Membership expired.')} className="btn btn-ghost !px-2.5 !py-1 !text-xs disabled:opacity-60">
                          Expire
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => window.confirm('Cancel this membership?') && void onSave({ id: r.id, action: 'cancel' }, 'Membership cancelled.')}
                          className="btn btn-ghost !px-2.5 !py-1 !text-xs disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                    {canRefund ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const notes = window.prompt('Refund note (optional)');
                          if (notes === null) return;
                          if (window.confirm('Mark this membership refunded and refund the captured payment where applicable?')) {
                            void onSave({ id: r.id, action: 'refund', notes }, 'Refund recorded.');
                          }
                        }}
                        className="btn btn-orange !px-2.5 !py-1 !text-xs disabled:opacity-60"
                      >
                        Refund
                      </button>
                    ) : null}
                  </>
                );
              }
            : undefined
        }
      />
      {!showActions ? <ReadOnlyHint what="memberships" /> : null}
    </>
  );
}

function PaymentsTab({
  rows,
  canExport,
  canManage,
  onCreate,
}: {
  rows: Row[];
  canExport: boolean;
  canManage: boolean;
  onCreate: () => void;
}) {
  const columns: DataColumn<Row>[] = [
    {
      key: 'paid_at',
      label: 'Paid at',
      get: (r) => r.paid_at || r.created_at,
      render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.paid_at || r.created_at)}</span>,
    },
    {
      key: 'member_name',
      label: 'Member',
      get: (r) => `${r.member_name || ''} ${r.member_phone || ''} ${r.member_email || ''}`,
      exportValue: (r) => r.member_name || '',
      render: (r) => (
        <div className="min-w-[140px]">
          <p className="font-semibold text-paper">{r.member_name || '—'}</p>
          {r.member_phone ? <div className="text-xs text-muted">{r.member_phone}</div> : null}
          {r.member_email ? <div className="text-xs text-muted">{r.member_email}</div> : null}
        </div>
      ),
    },
    { key: 'plan_name', label: 'Plan', render: (r) => r.plan_name || <span className="text-muted">—</span> },
    { key: 'amount_inr', label: 'Amount', align: 'right', render: (r) => <span className="whitespace-nowrap font-semibold">{formatINR(r.amount_inr)}</span> },
    {
      key: 'channel',
      label: 'Paid',
      get: (r) => paymentChannel(r.gateway),
      exportValue: (r) => paymentChannel(r.gateway),
      render: (r) => {
        const ch = paymentChannel(r.gateway);
        return (
          <span
            className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide ${
              ch === 'offline' ? 'border-orange/45 bg-orange/10 text-orange' : 'border-volt/45 bg-volt/10 text-volt'
            }`}
          >
            {ch === 'offline' ? 'Offline at gym' : 'Online'}
          </span>
        );
      },
    },
    {
      key: 'payment_mode',
      label: 'Mode',
      exportValue: (r) => paymentModeLabel(r.payment_mode, r.method),
      render: (r) => <span className="text-xs text-paper/90">{paymentModeLabel(r.payment_mode, r.method)}</span>,
    },
    { key: 'status', label: 'Status', render: (r) => <StatusPill value={r.status} /> },
    {
      key: 'refund_reason',
      label: 'Refund safeguard',
      get: (r) => `${r.refund_reason || ''} ${r.refund_needs_manual ? 'manual' : ''}`,
      render: (r) => {
        if (!r.refund_reason) return <span className="text-muted">-</span>;
        const reasons: Record<string, string> = {
          membership_closed: 'Membership was already closed',
          membership_missing: 'Membership record missing',
          membership_active: 'Member already had an active membership',
          plan_missing: 'Plan missing',
          amount_mismatch: 'Paid amount did not match',
          unknown_subscription: 'Unknown autopay subscription',
          unknown_order: 'Unknown order',
        };
        const label = reasons[String(r.refund_reason)] || String(r.refund_reason);
        const manual = Boolean(r.refund_needs_manual);
        return (
          <div className="min-w-[170px] text-xs">
            <span className={manual ? 'font-semibold text-orange' : 'text-paper'}>
              {manual ? 'Needs manual refund' : r.status === 'refunded' ? 'Refunded automatically' : 'Automatic refund in progress'}
            </span>
            <div className="text-muted">{label}</div>
            {manual && r.refund_last_error ? <div className="break-words text-[0.68rem] text-muted">Check Razorpay: {String(r.refund_last_error).slice(0, 120)}</div> : null}
          </div>
        );
      },
    },
    { key: 'recorded_by_email', label: 'Recorded by', hideByDefault: true, render: (r) => <span className="text-xs text-muted">{r.recorded_by_email || '-'}</span> },
    { key: 'reference_note', label: 'Note', hideByDefault: true, render: (r) => <span className="text-xs text-muted">{r.reference_note || '—'}</span> },
    {
      key: 'gateway',
      label: 'Gateway',
      hideByDefault: true,
      exportValue: (r) => `${r.gateway || ''}${r.method ? ` (${r.method})` : ''}`,
      render: (r) => (
        <span className="text-xs capitalize">
          {r.gateway}
          {r.method ? ` · ${r.method}` : ''}
        </span>
      ),
    },
    { key: 'razorpay_order_id', label: 'Order ID', hideByDefault: true, render: (r) => <span className="font-mono text-[0.68rem] text-muted">{r.razorpay_order_id || '—'}</span> },
    {
      key: 'reference',
      label: 'Reference',
      hideByDefault: true,
      get: (r) => r.razorpay_payment_id || r.refund_id || '',
      render: (r) => <span className="font-mono text-[0.68rem] text-muted">{r.razorpay_payment_id || r.refund_id || '—'}</span>,
    },
    { key: 'refund_id', label: 'Refund ID', hideByDefault: true, render: (r) => <span className="font-mono text-[0.68rem] text-muted">{r.refund_id || '—'}</span> },
    { key: 'method', label: 'Method', hideByDefault: true },
    { key: 'currency', label: 'Currency', hideByDefault: true },
    { key: 'failure_reason', label: 'Failure', hideByDefault: true, render: (r) => <span className="text-xs text-orange">{r.failure_reason || ''}</span> },
    { key: 'verified_at', label: 'Verified', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.verified_at)}</span> },
    { key: 'created_at', label: 'Created', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
  ];
  return (
    <DataTable<Row>
      rows={rows}
      columns={columns}
      rowKey={(r) => String(r.id)}
      title="Payments"
      subtitle="Online and offline payments with plan, mode and date-time. Offline entries ask only for the plan and mode — the time is recorded automatically. Refunds are started from Memberships."
      empty="No payments yet."
      exportName="payments"
      canExport={canExport}
      toolbarExtra={
        canManage ? (
          <button type="button" data-guide-id="admin-payments-record" onClick={onCreate} className="btn btn-volt px-3 py-1.5 text-xs">
            <Plus size={14} aria-hidden /> Record offline payment
          </button>
        ) : null
      }
    />
  );
}

/* ────────────────────────── plans / offers ────────────────────────── */

function PlansTab({ rows, canEdit, canExport, onSave }: { rows: Row[]; canEdit: boolean; canExport: boolean; onSave: TabSave }) {
  if (!canEdit) {
    const columns: DataColumn<Row>[] = [
      { key: 'name', label: 'Plan', render: (r) => <span className="font-semibold text-paper">{r.name}</span> },
      { key: 'slug', label: 'Slug', hideByDefault: true },
      { key: 'price_inr', label: 'Price', align: 'right', render: (r) => (r.price_inr !== null && r.price_inr !== undefined ? formatINR(r.price_inr) : <span className="text-muted">—</span>) },
      { key: 'duration_months', label: 'Months', align: 'right', render: (r) => (r.duration_months ? `${r.duration_months}` : <span className="text-muted">—</span>) },
      {
        key: 'public',
        label: 'Visibility',
        get: (r) => PUBLISH_STATE_LABELS[planPublishState(r)],
        exportValue: (r) => PUBLISH_STATE_LABELS[planPublishState(r)],
        render: (r) => {
          const st = planPublishState(r);
          return (
            <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide ${publishPillClass(st)}`}>
              {PUBLISH_STATE_LABELS[st]}
            </span>
          );
        },
      },
      { key: 'terms_status', label: 'Terms' },
      { key: 'publish_at', label: 'Scheduled for', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{r.publish_at ? fmtWhen(r.publish_at) : '—'}</span> },
      { key: 'seats_sold', label: 'Sold', hideByDefault: true },
      { key: 'seats_total', label: 'Seats', hideByDefault: true },
      { key: 'features', label: 'Features', hideByDefault: true, exportValue: (r) => (Array.isArray(r.features) ? r.features.join('; ') : '') },
    ];
    return (
      <>
        <DataTable<Row> rows={rows} columns={columns} rowKey={(r) => String(r.id)} title="Membership plans" subtitle="Read-only view. A plan is public only when the Public switch is ON, terms are VERIFIED, priced, in season and its scheduled release time has passed." empty="No plans found." exportName="plans" canExport={canExport} />
        <ReadOnlyHint what="plans" />
      </>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-paper">Membership plans ({rows.length})</h2>
        <p className="mt-0.5 text-xs text-muted">
          A plan is public only when the <span className="text-paper">Public</span> switch is ON, the terms are VERIFIED, a confirmed price and duration are set, today is inside the validity dates, and the scheduled release time (if any) has passed. Public OFF hides it from the public site but it stays listed here for admins.
        </p>
      </div>
      <div className="grid gap-3">
        {rows.map((p) => (
          <PlanEditor key={p.id} p={p} onSave={onSave} busy={false} />
        ))}
        {!rows.length ? <p className="text-sm text-muted">No plans found.</p> : null}
      </div>
    </div>
  );
}

function PlanEditor({ p, onSave }: { p: Row; onSave: TabSave; busy: boolean }) {
  const [name, setName] = useState(p.name || '');
  const [description, setDescription] = useState(p.description || '');
  const [duration, setDuration] = useState(p.duration_months === null || p.duration_months === undefined ? '' : String(p.duration_months));
  const [price, setPrice] = useState(p.price_inr === null || p.price_inr === undefined ? '' : String(p.price_inr));
  const [joining, setJoining] = useState(p.joining_fee_inr === null || p.joining_fee_inr === undefined ? '' : String(p.joining_fee_inr));
  const [seats, setSeats] = useState(p.seats_total === null || p.seats_total === undefined ? '' : String(p.seats_total));
  const [features, setFeatures] = useState<string[]>(() => (Array.isArray(p.features) ? p.features.map((f) => String(f)) : []));
  const [pt, setPt] = useState(Boolean(p.pt_included));
  const [autoRenew, setAutoRenew] = useState(Boolean(p.auto_renew));
  const [terms, setTerms] = useState(p.terms_status || 'TERMS_PENDING');
  const [active, setActive] = useState(Boolean(p.active));
  const [publishAt, setPublishAt] = useState(isoToLocalInput(p.publish_at));
  const [saving, setSaving] = useState(false);
  const publishIso = localInputToIso(publishAt) || null;
  const priceValue = price === '' ? null : Number(price);
  const durationValue = duration === '' ? null : Number(duration);
  const computed = planPublishState({
    ...p,
    active,
    terms_status: terms,
    price_inr: priceValue,
    duration_months: durationValue,
    publish_at: publishIso,
  });
  const blockedReason =
    computed === 'hidden' && active
      ? terms !== 'VERIFIED'
        ? 'Public switch is ON, but the plan stays hidden until the terms are VERIFIED.'
        : priceValue === null || durationValue === null
          ? 'Public switch is ON, but the plan stays hidden until a confirmed price and duration are set.'
          : 'Public switch is ON, but today is outside the plan’s validity dates, so it is hidden from the public site.'
      : undefined;

  async function submit() {
    setSaving(true);
    await onSave(
      {
        slug: p.slug,
        name,
        description,
        duration_months: durationValue,
        price_inr: priceValue,
        joining_fee_inr: joining === '' ? null : Number(joining),
        seats_total: seats === '' ? null : Number(seats),
        features: features.map((s) => s.trim()).filter(Boolean),
        pt_included: pt,
        auto_renew: autoRenew,
        terms_status: terms,
        active,
        publish_at: publishIso,
      },
      'Plan saved.',
    );
    setSaving(false);
  }

  return (
    <section className="card p-4 md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold uppercase tracking-wide text-paper">{p.name}</h3>
          <p className="font-mono text-xs text-muted">slug: {p.slug}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            data-publish-state={computed}
            className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-wide ${publishPillClass(computed)}`}
          >
            {PUBLISH_STATE_LABELS[computed]}
          </span>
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
          <ListField
            id={`plan-features-${p.id}`}
            label="Features"
            items={features}
            onChange={setFeatures}
            placeholder="e.g. Full gym floor access"
            addLabel="Add feature"
            emptyText="No features listed yet. Add each feature as its own row."
            max={12}
            maxLength={160}
            hint="Each row is one feature shown on the Membership page."
          />
        </div>
      </div>
      <div className="mt-4">
        <PublishControl
          idPrefix={`plan-${p.id}`}
          active={active}
          onActiveChange={setActive}
          publishAt={publishAt}
          onPublishAtChange={setPublishAt}
          state={computed}
          blockedReason={blockedReason}
          scheduleHint="Leave blank to make the plan public immediately when Public is ON and the plan is verified & priced. Times use this computer’s time zone."
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
        <label className="inline-flex items-center gap-2 text-paper/85">
          <input type="checkbox" checked={pt} onChange={(e) => setPt(e.target.checked)} className="h-4 w-4 accent-volt" /> PT included
        </label>
        <label className="inline-flex items-center gap-2 text-paper/85">
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="h-4 w-4 accent-volt" /> Auto-renew
        </label>
        <button type="button" disabled={saving} onClick={() => void submit()} className="btn btn-volt ml-auto px-4 py-2 text-sm disabled:opacity-60">
          {saving ? 'Saving…' : 'Save plan'}
        </button>
      </div>
    </section>
  );
}

function OffersTab({ rows, canEdit, canExport, onSave }: { rows: Row[]; canEdit: boolean; canExport: boolean; onSave: TabSave }) {
  if (!canEdit) {
    const columns: DataColumn<Row>[] = [
      { key: 'title', label: 'Offer', render: (r) => <span className="font-semibold text-paper">{r.title}</span> },
      { key: 'slug', label: 'Slug', hideByDefault: true },
      { key: 'price_inr', label: 'Price', align: 'right', render: (r) => (r.price_inr !== null && r.price_inr !== undefined ? formatINR(r.price_inr) : <span className="text-muted">—</span>) },
      { key: 'duration_months', label: 'Months', align: 'right' },
      {
        key: 'public',
        label: 'Visibility',
        get: (r) => PUBLISH_STATE_LABELS[offerPublishState(r)],
        exportValue: (r) => PUBLISH_STATE_LABELS[offerPublishState(r)],
        render: (r) => {
          const st = offerPublishState(r);
          return (
            <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide ${publishPillClass(st)}`}>
              {PUBLISH_STATE_LABELS[st]}
            </span>
          );
        },
      },
      { key: 'terms_status', label: 'Terms' },
      { key: 'publish_at', label: 'Scheduled for', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{r.publish_at ? fmtWhen(r.publish_at) : '—'}</span> },
      { key: 'valid_from', label: 'From', hideByDefault: true },
      { key: 'valid_to', label: 'To', hideByDefault: true },
      { key: 'description', label: 'Description', hideByDefault: true },
    ];
    return (
      <>
        <DataTable<Row> rows={rows} columns={columns} rowKey={(r) => String(r.id)} title="Offers" subtitle="Read-only view. Offers are public only when the Public switch is ON, VERIFIED, priced, in season and their scheduled release time has passed." empty="No offers found." exportName="offers" canExport={canExport} />
        <ReadOnlyHint what="offers" />
      </>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-paper">Offers ({rows.length})</h2>
        <p className="mt-0.5 text-xs text-muted">
          An offer is public only when the <span className="text-paper">Public</span> switch is ON, its terms are VERIFIED with a confirmed price and duration, today is inside the validity dates, and the scheduled release time (if any) has passed. Public OFF hides it from the public site but it stays listed here for admins. Nothing is invented — enter only gym-approved terms.
        </p>
      </div>
      <div className="grid gap-3">
        {rows.map((o) => (
          <OfferEditor key={o.id} o={o} onSave={onSave} />
        ))}
        {!rows.length ? <p className="text-sm text-muted">No offers found.</p> : null}
      </div>
    </div>
  );
}

function OfferEditor({ o, onSave }: { o: Row; onSave: TabSave }) {
  const [title, setTitle] = useState(o.title || '');
  const [description, setDescription] = useState(o.description || '');
  const [price, setPrice] = useState(o.price_inr === null || o.price_inr === undefined ? '' : String(o.price_inr));
  const [duration, setDuration] = useState(o.duration_months === null || o.duration_months === undefined ? '' : String(o.duration_months));
  const [inclusions, setInclusions] = useState<string[]>(() => (Array.isArray(o.inclusions) ? o.inclusions.map((s) => String(s)) : []));
  const [notes, setNotes] = useState(o.terms_notes || '');
  const [validFrom, setValidFrom] = useState(o.valid_from || '');
  const [validTo, setValidTo] = useState(o.valid_to || '');
  const [terms, setTerms] = useState(o.terms_status || 'TERMS_PENDING');
  const [active, setActive] = useState(Boolean(o.active));
  const [publishAt, setPublishAt] = useState(isoToLocalInput(o.publish_at));
  const [saving, setSaving] = useState(false);
  const publishIso = localInputToIso(publishAt) || null;
  const priceValue = price === '' ? null : Number(price);
  const durationValue = duration === '' ? null : Number(duration);
  const computed = offerPublishState({
    ...o,
    active,
    terms_status: terms,
    price_inr: priceValue,
    duration_months: durationValue,
    publish_at: publishIso,
  });
  const blockedReason =
    computed === 'hidden' && active
      ? terms !== 'VERIFIED'
        ? 'Public switch is ON, but the offer stays hidden until the terms are VERIFIED.'
        : priceValue === null || durationValue === null
          ? 'Public switch is ON, but the offer stays hidden until a confirmed price and duration are set.'
          : 'Public switch is ON, but today is outside the offer’s validity dates, so it is hidden from the public site.'
      : undefined;

  async function submit() {
    setSaving(true);
    await onSave(
      {
        id: o.id,
        title,
        description,
        price_inr: priceValue,
        duration_months: durationValue,
        inclusions: inclusions.map((s) => s.trim()).filter(Boolean),
        terms_notes: notes,
        valid_from: validFrom || null,
        valid_to: validTo || null,
        terms_status: terms,
        active,
        publish_at: publishIso,
      },
      'Offer saved.',
    );
    setSaving(false);
  }

  return (
    <section className="card p-4 md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold uppercase tracking-wide text-paper">{o.title}</h3>
          <p className="font-mono text-xs text-muted">slug: {o.slug}</p>
        </div>
        <span
          data-publish-state={computed}
          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-wide ${publishPillClass(computed)}`}
        >
          {PUBLISH_STATE_LABELS[computed]}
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
          <ListField
            id={`offer-inclusions-${o.id}`}
            label="Inclusions"
            items={inclusions}
            onChange={setInclusions}
            placeholder="e.g. 1 month free personal training"
            addLabel="Add inclusion"
            emptyText="No inclusions listed yet. Add each inclusion as its own row."
            max={12}
            maxLength={200}
            hint="Each row is one inclusion shown on the Membership page."
          />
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
      </div>
      <div className="mt-4">
        <PublishControl
          idPrefix={`offer-${o.id}`}
          active={active}
          onActiveChange={setActive}
          publishAt={publishAt}
          onPublishAtChange={setPublishAt}
          state={computed}
          blockedReason={blockedReason}
          scheduleHint="Leave blank to make the offer public immediately when Public is ON and the offer is verified & priced. Times use this computer’s time zone."
        />
      </div>
      <div className="mt-4 flex justify-end">
        <button type="button" disabled={saving} onClick={() => void submit()} className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60">
          {saving ? 'Saving…' : 'Save offer'}
        </button>
      </div>
    </section>
  );
}

/* ────────────────────────── trainers / gallery ────────────────────────── */

type TrainerForm = {
  id: string;
  name: string;
  role_title: string;
  specializations: string;
  bio: string;
  photo_url: string;
  verified: boolean;
  active: boolean;
  sort_order: number;
  email: string;
  add_to_admin: boolean;
  is_super_admin: boolean;
  permissions: AdminPermission[];
};

const EMPTY_TRAINER: TrainerForm = {
  id: '',
  name: '',
  role_title: '',
  specializations: '',
  bio: '',
  photo_url: '',
  verified: false,
  active: false,
  sort_order: 0,
  email: '',
  add_to_admin: false,
  is_super_admin: false,
  permissions: [],
};

/** Read-only access label for a trainer row (public profile only / trainer login / admin). */
function trainerAccessLabel(r: Row): { label: string; cls: string } {
  if (r.admin_status) {
    return {
      label: r.admin_status === 'active' ? 'Admin — active' : 'Admin — invite pending',
      cls: 'border-volt/50 bg-volt/10 text-volt',
    };
  }
  if (r.email) {
    return { label: r.user_id ? 'Trainer login — active' : 'Trainer login — invite pending', cls: 'border-sky-400/50 bg-sky-400/10 text-sky-300' };
  }
  return { label: 'No login (profile only)', cls: 'border-line text-muted' };
}

function TrainersTab({
  rows,
  canEdit,
  canExport,
  token,
  onSave,
  canManageAdmins,
  adminIsSuper,
  adminPerms,
}: {
  rows: Row[];
  canEdit: boolean;
  canExport: boolean;
  token: string | null;
  onSave: TabSave;
  canManageAdmins: boolean;
  adminIsSuper: boolean;
  adminPerms: AdminPermission[];
}) {
  const grantable = useMemo<AdminPermission[]>(
    () => (adminIsSuper ? ADMIN_PERMISSIONS.map((p) => p.key) : adminPerms),
    [adminIsSuper, adminPerms],
  );
  const [form, setForm] = useState<TrainerForm>({ ...EMPTY_TRAINER });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const accessColumns: DataColumn<Row>[] = [
    {
      key: 'name',
      label: 'Trainer',
      render: (r) => <span className="font-semibold text-paper">{r.name}</span>,
    },
    { key: 'role_title', label: 'Role', render: (r) => r.role_title || <span className="text-muted">—</span> },
    {
      key: 'email',
      label: 'Login email',
      get: (r) => r.email || '',
      render: (r) => (r.email ? <span className="text-xs text-paper/85">{r.email}</span> : <span className="text-xs text-muted">—</span>),
    },
    {
      key: 'access',
      label: 'Access',
      get: (r) => trainerAccessLabel(r).label,
      exportValue: (r) => trainerAccessLabel(r).label,
      render: (r) => {
        const a = trainerAccessLabel(r);
        return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide ${a.cls}`}>{a.label}</span>;
      },
    },
    { key: 'verified', label: 'Verified' },
    { key: 'active', label: 'Active' },
    { key: 'specializations', label: 'Specializations', hideByDefault: true, exportValue: (r) => (Array.isArray(r.specializations) ? r.specializations.join(', ') : '') },
    { key: 'sort_order', label: 'Order', hideByDefault: true },
    { key: 'bio', label: 'Bio', hideByDefault: true },
  ];

  if (!canEdit) {
    return (
      <>
        <DataTable<Row> rows={rows} columns={accessColumns} rowKey={(r) => String(r.id)} title="Trainers" subtitle="Read-only view. Public pages only show verified, active profiles." empty="No trainer profiles yet." exportName="trainers" canExport={canExport} />
        <ReadOnlyHint what="trainers" />
      </>
    );
  }

  const currentRow = form.id ? rows.find((r) => String(r.id) === form.id) : null;
  const existingAdmin = Boolean(currentRow?.admin_status);
  const accessMode = trainerAccessMode(form.email, form.add_to_admin);

  const edit = (r: Row) => {
    setFormError('');
    const storedPerms = expandAdminPermissions(r.admin_permissions);
    const defaults = expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS).filter((p) => grantable.includes(p));
    setForm({
      id: String(r.id),
      name: r.name || '',
      role_title: r.role_title || '',
      specializations: Array.isArray(r.specializations) ? r.specializations.join(', ') : '',
      bio: r.bio || '',
      photo_url: r.photo_url || '',
      verified: Boolean(r.verified),
      active: Boolean(r.active),
      sort_order: r.sort_order ?? 0,
      email: r.email || '',
      add_to_admin: Boolean(r.admin_status),
      is_super_admin: Boolean(r.admin_is_super),
      permissions: storedPerms.length ? storedPerms : defaults,
    });
  };

  function resetForm() {
    setFormError('');
    setForm({ ...EMPTY_TRAINER });
  }

  async function submit() {
    if (saving) return;
    setFormError('');
    const email = normalizeEmail(form.email);
    if (form.add_to_admin && !email) {
      setFormError('Enter an email address to give this trainer admin access.');
      return;
    }
    const grantingAdmin = Boolean(email) && form.add_to_admin && !existingAdmin;
    let perms = form.add_to_admin ? expandAdminPermissions(form.permissions) : [];
    if (grantingAdmin) {
      if (!canManageAdmins) {
        setFormError('You need the admin-management permission to give a trainer admin access.');
        return;
      }
      if (form.is_super_admin && !adminIsSuper) {
        setFormError('Only a super admin can add another super admin.');
        return;
      }
      if (form.is_super_admin) perms = [];
      else if (!adminIsSuper) {
        const extra = perms.filter((p) => !adminPerms.includes(p));
        if (extra.length) {
          setFormError('You can only grant permissions your own admin account has.');
          return;
        }
      }
    }
    setSaving(true);
    let ok = false;
    try {
      ok = await onSave(
        {
          id: form.id || undefined,
          name: form.name,
          role_title: form.role_title,
          specializations: form.specializations.split(',').map((s) => s.trim()).filter(Boolean),
          bio: form.bio,
          photo_url: form.photo_url,
          verified: form.verified,
          active: form.active,
          sort_order: Number(form.sort_order) || 0,
          email,
          add_to_admin: Boolean(email) && form.add_to_admin,
          is_super_admin: Boolean(email) && form.add_to_admin && form.is_super_admin,
          permissions: perms,
        },
        undefined,
      );
      if (ok && !form.id) setForm({ ...EMPTY_TRAINER });
    } finally {
      setSaving(false);
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file || !token) return;
    setUploading(true);
    const out = await uploadImage(token, file, 'trainers');
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
    if (!out.ok) {
      window.alert(out.error);
      return;
    }
    setForm((f) => ({ ...f, photo_url: out.url }));
  }

  const adminToggleDisabled = !canManageAdmins && !existingAdmin;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <DataTable<Row>
        rows={rows}
        columns={accessColumns}
        rowKey={(r) => String(r.id)}
        title="Trainers"
        empty="No trainer profiles yet. Public pages stay hidden until a verified, active profile exists."
        exportName="trainers"
        canExport={canExport}
        actions={(r) => <EditButton onClick={() => edit(r)} />}
      />
      <Panel title={form.id ? 'Edit trainer' : 'Add trainer'}>
        <div className="grid gap-3">
          {formError ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-sm text-paper">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-orange" aria-hidden /> {formError}
            </p>
          ) : null}
          <div>
            <label className="label" htmlFor="tr-name">Name</label>
            <input id="tr-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="label" htmlFor="tr-role">Role title</label>
            <input id="tr-role" value={form.role_title} onChange={(e) => setForm({ ...form, role_title: e.target.value })} className={inputCls} placeholder="e.g. Strength Coach" />
          </div>
          <div>
            <label className="label" htmlFor="tr-specs">Specializations (comma separated)</label>
            <input id="tr-specs" value={form.specializations} onChange={(e) => setForm({ ...form, specializations: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="label" htmlFor="tr-bio">Bio (verified facts only)</label>
            <textarea id="tr-bio" rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={`${inputCls} resize-y`} />
          </div>
          <div>
            <label className="label">Photo</label>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || !token} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-60">
                <Upload size={13} aria-hidden /> {uploading ? 'Uploading…' : 'Upload photo'}
              </button>
              {form.photo_url ? <img src={form.photo_url} alt="" className="h-12 w-12 rounded-lg border border-line object-cover" /> : null}
              {form.photo_url ? (
                <button type="button" onClick={() => setForm({ ...form, photo_url: '' })} className="rounded-full border border-line p-1.5 text-muted hover:border-orange/60 hover:text-orange" aria-label="Remove photo">
                  <X size={13} aria-hidden />
                </button>
              ) : null}
            </div>
            <input value={form.photo_url} onChange={(e) => setForm({ ...form, photo_url: e.target.value })} className={`${inputCls} mt-2`} placeholder="/images/trainers/… or https://…" aria-label="Photo URL" />
          </div>

          <div className="rounded-xl border border-line bg-ink/40 p-3" data-trainer-access>
            <p className="text-[0.65rem] font-bold uppercase tracking-wider text-muted">Login &amp; access (optional)</p>
            <div className="mt-2">
              <label className="label" htmlFor="tr-email">Login email (optional)</label>
              <input
                id="tr-email"
                type="email"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: normalizeEmail(e.target.value) })}
                className={`${inputCls} lowercase`}
                placeholder="trainer@example.com — leave blank for a profile with no login"
              />
              <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">
                {accessMode === 'none'
                  ? 'No email = public trainer profile only. No login is created.'
                  : accessMode === 'admin'
                    ? 'This email gets the normal admin invite: they create their password at /admin/signup and can open the admin dashboard with the permissions below.'
                    : 'Trainer-only login: they create their password at /trainer and see only their trainer profile — no admin dashboard, no member billing.'}
              </p>
            </div>
            <label
              className={`mt-3 flex items-start gap-2.5 text-sm ${
                accessMode === 'none' || adminToggleDisabled ? 'cursor-not-allowed text-muted' : 'text-paper'
              }`}
            >
              <input
                id="tr-add-to-admin"
                type="checkbox"
                checked={form.add_to_admin && accessMode !== 'none'}
                disabled={accessMode === 'none' || adminToggleDisabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setForm((f) => ({
                    ...f,
                    add_to_admin: next,
                    is_super_admin: next ? f.is_super_admin : false,
                    permissions:
                      next && f.permissions.length === 0
                        ? expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS).filter((p) => grantable.includes(p))
                        : f.permissions,
                  }));
                }}
                className="mt-0.5 h-4 w-4 accent-volt disabled:opacity-40"
              />
              <span>
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck size={15} className="text-volt" aria-hidden /> Add to admin
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  {adminToggleDisabled
                    ? 'You need the admin-management permission to give a trainer admin access.'
                    : 'Checked = admin dashboard access with the same permissions and rules as adding an admin. Unchecked = trainer-only login and profile.'}
                </span>
              </span>
            </label>
            {accessMode === 'admin' && existingAdmin ? (
              <p className="mt-2 rounded-lg border border-volt/30 bg-volt/5 px-2.5 py-2 text-[0.72rem] leading-relaxed text-paper">
                {form.email} already has admin access ({currentRow?.admin_status === 'active' ? 'active' : 'invite pending'}). To change their permissions or super-admin status, use the Admins tab. Uncheck “Add to admin” and save to remove admin access while keeping their trainer login.
              </p>
            ) : null}
            {accessMode === 'none' && form.add_to_admin ? null : null}
            {accessMode === 'admin' && !existingAdmin ? (
              <div className="mt-3">
                <PermissionPicker
                  idPrefix="trainer-perm"
                  permissions={form.permissions}
                  onChange={(next) => setForm((f) => ({ ...f, permissions: next }))}
                  grantable={grantable}
                  isSuper={form.is_super_admin}
                  onSuperChange={(next) => setForm((f) => ({ ...f, is_super_admin: next }))}
                  canGrantSuper={adminIsSuper}
                />
              </div>
            ) : null}
            {form.add_to_admin && accessMode === 'none' ? (
              <p className="mt-2 text-[0.72rem] leading-relaxed text-orange">Enter an email address above to give this trainer admin access.</p>
            ) : null}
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
            <button type="button" disabled={saving} onClick={() => void submit()} className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60">
              {form.id ? (saving ? 'Saving…' : 'Save trainer') : (
                <>
                  <Plus size={15} aria-hidden /> Add trainer
                </>
              )}
            </button>
            {form.id ? (
              <button type="button" onClick={resetForm} className="btn btn-ghost px-4 py-2 text-sm">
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

function GalleryTab({ rows, canEdit, canExport, token, onSave }: { rows: Row[]; canEdit: boolean; canExport: boolean; token: string | null; onSave: TabSave }) {
  const [form, setForm] = useState({ ...EMPTY_GALLERY });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!canEdit) {
    const columns: DataColumn<Row>[] = [
      {
        key: 'title',
        label: 'Image',
        render: (r) => (
          <div className="flex items-center gap-2.5">
            <img src={r.image_url} alt="" className="h-10 w-14 shrink-0 rounded-lg border border-line object-cover" />
            <span className="font-semibold text-paper">{r.title}</span>
          </div>
        ),
      },
      { key: 'category', label: 'Category', render: (r) => r.category || <span className="text-muted">—</span> },
      { key: 'approved', label: 'Approved' },
      { key: 'sort_order', label: 'Order', hideByDefault: true },
      { key: 'credit', label: 'Credit', hideByDefault: true },
      { key: 'alt_text', label: 'Alt text', hideByDefault: true },
    ];
    return (
      <>
        <DataTable<Row> rows={rows} columns={columns} rowKey={(r) => String(r.id)} title="Gallery media" subtitle="Read-only view. Only approved images appear on the public gallery." empty="No gallery items." exportName="gallery" canExport={canExport} />
        <ReadOnlyHint what="gallery images" />
      </>
    );
  }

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

  async function submit() {
    setSaving(true);
    const ok = await onSave(
      {
        id: form.id || undefined,
        title: form.title,
        alt_text: form.alt_text,
        image_url: form.image_url,
        category: form.category,
        credit: form.credit,
        approved: form.approved,
        sort_order: Number(form.sort_order) || 0,
      },
      'Gallery saved.',
    );
    setSaving(false);
    if (ok) setForm({ ...EMPTY_GALLERY });
  }

  async function remove(r: Row) {
    if (!window.confirm('Delete this gallery item?')) return;
    await onSave({ action: 'delete', id: r.id }, 'Gallery item deleted.');
  }

  async function pickImage(file: File | undefined) {
    if (!file || !token) return;
    setUploading(true);
    const out = await uploadImage(token, file, 'gallery');
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
    if (!out.ok) {
      window.alert(out.error);
      return;
    }
    setForm((f) => ({ ...f, image_url: out.url }));
  }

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
                onClick={() => void remove(r)}
                className="rounded-full border border-line p-2 text-muted transition-colors hover:border-orange/60 hover:text-orange"
                aria-label={`Delete ${r.title}`}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          ))}
          {!rows.length ? <p className="text-sm text-muted">No gallery items yet.</p> : null}
        </div>
      </Panel>
      <Panel title={form.id ? 'Edit image' : 'Add image'}>
        <div className="grid gap-3">
          <div>
            <label className="label">Title</label>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="label">Image</label>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => void pickImage(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || !token} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-60">
                <Upload size={13} aria-hidden /> {uploading ? 'Uploading…' : 'Upload image'}
              </button>
              <span className="text-[0.7rem] text-muted">JPG, PNG, WebP or GIF · up to 5 MB</span>
            </div>
            {form.image_url ? <img src={form.image_url} alt="" className="mt-2 h-24 w-full max-w-[220px] rounded-xl border border-line object-cover" /> : null}
            <input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} className={`${inputCls} mt-2`} placeholder="/images/gallery/… or https://…" aria-label="Image URL" />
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
            <button type="button" disabled={saving || !form.title || !form.alt_text || !form.image_url} onClick={() => void submit()} className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60">
              {form.id ? (
                saving ? 'Saving…' : 'Save image'
              ) : (
                <>
                  <Plus size={15} aria-hidden /> Add image
                </>
              )}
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

/* ────────────────────────── audit log / webhooks ────────────────────────── */

function AuditTab({ logs, webhooks, canExport }: { logs: Row[]; webhooks: Row[]; canExport: boolean }) {
  const logColumns: DataColumn<Row>[] = [
    { key: 'created_at', label: 'When', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
    { key: 'actor_email', label: 'Actor', render: (r) => <span className="text-xs">{r.actor_email || '—'}</span> },
    { key: 'action', label: 'Action', render: (r) => <span className="font-mono text-[0.72rem] text-volt">{r.action}</span> },
    { key: 'entity', label: 'Entity', render: (r) => <span className="text-xs">{r.entity || '—'}</span> },
    { key: 'entity_id', label: 'Entity ID', hideByDefault: true, render: (r) => <span className="font-mono text-[0.68rem] text-muted">{r.entity_id || '—'}</span> },
    {
      key: 'details',
      label: 'Details',
      exportValue: (r) => (r.details === null || r.details === undefined ? '' : typeof r.details === 'string' ? r.details : JSON.stringify(r.details)),
      render: (r) => {
        const text = r.details === null || r.details === undefined ? '' : typeof r.details === 'string' ? r.details : JSON.stringify(r.details);
        return text ? (
          <span className="line-clamp-3 block max-w-[380px] break-all font-mono text-[0.68rem] text-muted" title={text}>
            {text}
          </span>
        ) : (
          <span className="text-muted">—</span>
        );
      },
    },
  ];
  const webhookColumns: DataColumn<Row>[] = [
    { key: 'processed_at', label: 'Processed', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.processed_at)}</span> },
    { key: 'provider', label: 'Provider' },
    { key: 'event_type', label: 'Event type' },
    { key: 'event_id', label: 'Event ID', render: (r) => <span className="font-mono text-[0.68rem] text-muted">{r.event_id}</span> },
  ];
  return (
    <div className="space-y-6">
      <DataTable<Row>
        rows={logs}
        columns={logColumns}
        rowKey={(r, i) => String(r.id || i)}
        title="Audit log"
        subtitle="Every admin action is recorded here (newest first)."
        empty="No audit entries yet."
        exportName="audit-log"
        canExport={canExport}
        initialPageSize={25}
      />
      <DataTable<Row>
        rows={webhooks}
        columns={webhookColumns}
        rowKey={(r, i) => String(r.id || i)}
        title="Payment webhook events"
        empty="No webhook events yet."
        exportName="webhooks"
        canExport={canExport}
        initialPageSize={10}
      />
    </div>
  );
}
