'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  History as HistoryIcon,
  MonitorUp,
  Pencil,
  Play,
  ScreenShareOff,
  SquarePen,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { AUTH_CHANGED_EVENT, readStoredAdminSession } from '@/lib/admin-session';
import {
  autoSessionTitle,
  formatHistoryTime,
  groupHistoryByDate,
  GUIDE_HISTORY_MAX_MESSAGES,
  pruneHistory,
  readHistoryStorage,
  removePromptTurn,
  sanitizeSession,
  upsertSession,
  writeHistoryStorage,
  type GuideHistorySession,
  type StoredGuideMessage,
} from '@/lib/guide/history';
import { SCREEN_IMAGE_MAX_CHARS } from '@/lib/guide/screen';
import type { GuideAction, GuideChatResponse, GuideContextResponse, GuideEmotion, GuideRole, GuideTourStep } from '@/lib/guide/types';
import Mascot from './Mascot';

const EMOTIONS: readonly GuideEmotion[] = ['idle', 'wave', 'point', 'celebrate', 'thinking'];
const MEMBER_TOKEN_KEY = 't3_member_token';
const DEFAULT_GREETING =
  "Hi! I'm T3 Guide. Need help with anything? Just ask - stuck? Tap Tour and I'll guide you step by step.";
const MAX_ACTIONS = 3;
const MAX_INPUT_HEIGHT = 120;
const HISTORY_PRUNE_INTERVAL_MS = 10 * 60 * 1000;

/** Rotating proactive prompts (D-047) that keep offering a hand without blocking the page. */
const PROACTIVE_NUDGES = [
  'Need help with anything? Just ask.',
  "Stuck? Just ask me - I'll guide you.",
  'Want a quick tour? Tap Tour.',
  "New here? I'll walk you through the site.",
  'I can point you to plans, trials and payments.',
  'Just ask, and I will show you exactly where to tap.',
] as const;
/** D-048: the help offer beside the mascot never goes blank - the next line replaces the current one in place. */
const NUDGE_FIRST_DELAY_MS = 2600;
const NUDGE_ROTATE_MS = 6500;
/** D-060: on phones the help offer stays above the mascot, so the Mechanic bubble sits above the offer as well. */
const MECH_PHONE_NUDGE_CLEARANCE = 62;

/** D-048: public header tabs (NAV_LINKS) the guide can visibly tap to teach users how to reach a page. */
const HEADER_NAV: Record<string, { id: string; label: string }> = {
  '/': { id: 'home', label: 'Home' },
  '/programs': { id: 'programs', label: 'Programs' },
  '/membership': { id: 'membership', label: 'Membership' },
  '/gallery': { id: 'gallery', label: 'Gallery' },
  '/trial': { id: 'trial', label: 'Free Trial' },
  '/contact': { id: 'contact', label: 'Contact' },
};

type ChatMsg = StoredGuideMessage;
type ViewMode = 'chat' | 'history';
type ScreenState = 'off' | 'requesting' | 'live' | 'denied' | 'unavailable';
type TourState = { index: number; total: number };
type HighlightBox = { x: number; y: number; w: number; h: number; label: string; annotation?: boolean; labelBelow?: boolean };

/** D-059: screenshot captured from the screen the user chose to share. Never stored or logged. */
const SCREEN_CAPTURE_MAX_WIDTH = 1280;
const SCREEN_CAPTURE_MAX_CHARS = 1_350_000;
const PAGE_TEXT_MAX_CHARS = 3000;
const SCREEN_CAPTURE_TIMEOUT_MS = 4500;

function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* ignore */
    }
  }
}

/**
 * D-059: compact snapshot of what is visibly on the current page, excluding the Guide panel itself.
 * Only rendered text/labels are read - input values, passwords and hidden fields are never included.
 */
function collectVisiblePageText(): string {
  if (typeof document === 'undefined' || typeof window === 'undefined' || !document.body) return '';
  const parts: string[] = [];
  let used = 0;
  const push = (raw: string) => {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (clean.length < 2) return;
    const clipped = clean.length > 260 ? `${clean.slice(0, 257)}...` : clean;
    if (used + clipped.length > PAGE_TEXT_MAX_CHARS) return;
    parts.push(clipped);
    used += clipped.length + 1;
  };
  const heading = document.querySelector('h1');
  if (heading) push(`Heading: ${heading.textContent || ''}`);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let guard = 0;
  while (node && used < PAGE_TEXT_MAX_CHARS && guard < 4500) {
    guard += 1;
    const text = node.nodeValue || '';
    const parent = node.parentElement;
    node = walker.nextNode();
    if (!parent || !text.trim()) continue;
    const tag = parent.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template' || tag === 'svg') continue;
    if (parent.closest('.t3g-root')) continue;
    if (parent.closest('[aria-hidden="true"]')) continue;
    const check = (parent as Element & { checkVisibility?: (opts?: Record<string, boolean>) => boolean }).checkVisibility;
    if (typeof check === 'function') {
      if (!check.call(parent, { checkOpacity: true, checkVisibilityCSS: true })) continue;
    } else {
      const style = window.getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
    }
    push(text);
  }
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body && !active.closest('.t3g-root')) {
    const label = active.getAttribute('aria-label') || active.getAttribute('placeholder') || active.getAttribute('name') || '';
    if (label) push(`Focused control: ${label}`);
  }
  const scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const scrollPct = Math.round(Math.min(100, Math.max(0, (window.scrollY / scrollMax) * 100)));
  const header = `Page ${window.location.pathname}${window.location.search} | viewport ${window.innerWidth}x${window.innerHeight} | scrolled ${scrollPct}%`;
  return `${header}\n${parts.join(' | ')}`.slice(0, PAGE_TEXT_MAX_CHARS);
}

/** Grabs one downscaled JPEG frame from the active shared screen stream. */
async function captureScreenFrame(stream: MediaStream): Promise<string | null> {
  const track = stream.getVideoTracks()[0];
  if (!track || track.readyState !== 'live') return null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        window.clearTimeout(timer);
        window.clearInterval(poll);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('resize', onReady);
      };
      const finish = (ok: boolean) => {
        if (settled) return;
        if (!ok) {
          settled = true;
          cleanup();
          reject(new Error('screen frame timeout'));
          return;
        }
        settled = true;
        cleanup();
        resolve();
      };
      const onReady = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) finish(true);
      };
      const timer = window.setTimeout(() => finish(false), SCREEN_CAPTURE_TIMEOUT_MS);
      const poll = window.setInterval(onReady, 80);
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('resize', onReady);
      try {
        void video.play().catch(() => {});
      } catch {
        /* ignore */
      }
      onReady();
    });
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    const scale = Math.min(1, SCREEN_CAPTURE_MAX_WIDTH / vw);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let quality = 0.72;
    let out = canvas.toDataURL('image/jpeg', quality);
    while (out.length > SCREEN_CAPTURE_MAX_CHARS && quality > 0.34) {
      quality -= 0.1;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    if (out.length > SCREEN_CAPTURE_MAX_CHARS) {
      const shrink = Math.sqrt(SCREEN_CAPTURE_MAX_CHARS / out.length) * 0.92;
      const smaller = document.createElement('canvas');
      smaller.width = Math.max(320, Math.round(canvas.width * shrink));
      smaller.height = Math.max(180, Math.round(canvas.height * shrink));
      const smallCtx = smaller.getContext('2d');
      if (!smallCtx) return null;
      smallCtx.drawImage(canvas, 0, 0, smaller.width, smaller.height);
      out = smaller.toDataURL('image/jpeg', 0.55);
    }
    return out.startsWith('data:image/jpeg;base64,') && out.length <= SCREEN_IMAGE_MAX_CHARS ? out : null;
  } catch {
    return null;
  } finally {
    try {
      video.pause();
      video.srcObject = null;
    } catch {
      /* ignore */
    }
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function newSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
    }
  } catch {
    /* fall through */
  }
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * D-051: copies text to the clipboard. Uses the async Clipboard API when the browser allows it and falls
 * back to a hidden textarea + execCommand for older browsers or when the permission is denied.
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* permission denied or insecure context - try the legacy path below */
  }
  try {
    if (typeof document === 'undefined' || !document.body) return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.left = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Reads the current bearer token from browser storage. The server always verifies it; the widget never trusts it for role display. */
function getAuthToken(): string {
  try {
    const admin = readStoredAdminSession();
    if (admin?.access_token) return admin.access_token;
    return window.sessionStorage.getItem(MEMBER_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function findTarget(targetId: string): HTMLElement | null {
  try {
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(targetId) : targetId.replace(/"/g, '\\"');
    return document.querySelector<HTMLElement>(`[data-guide-id="${escaped}"]`);
  } catch {
    return null;
  }
}

/** Admin-only target → admin tab mapping. Only dispatched while the server-verified role is admin. */
function adminTabForTarget(targetId: string): string | null {
  if (targetId.startsWith('admin-tab-')) return targetId.slice('admin-tab-'.length);
  if (targetId.startsWith('admin-section-')) return targetId.slice('admin-section-'.length);
  if (targetId === 'admin-export' || targetId === 'admin-panel') return 'overview';
  if (targetId === 'admin-payments-record') return 'payments';
  if (targetId === 'admin-members-add') return 'members';
  if (targetId === 'admin-updates-new') return 'updates';
  if (
    targetId === 'admin-mechanic' ||
    targetId === 'admin-mechanic-bubble' ||
    targetId === 'admin-mechanic-panel' ||
    targetId === 'admin-mechanic-run' ||
    targetId === 'admin-mechanic-latest' ||
    targetId === 'admin-mechanic-history' ||
    targetId === 'admin-mechanic-alert' ||
    targetId.startsWith('admin-mechanic-')
  ) {
    return 'mechanic';
  }
  return null;
}

async function waitForVisibleTarget(targetId: string, timeoutMs: number, stillActive: () => boolean): Promise<HTMLElement | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!stillActive()) return null;
    const el = findTarget(targetId);
    if (el) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (rect.width > 4 && rect.height > 4 && style.display !== 'none' && style.visibility !== 'hidden') return el;
    }
    await sleep(90);
  }
  return stillActive() ? findTarget(targetId) : null;
}

async function settleRect(el: HTMLElement, maxMs: number): Promise<DOMRect> {
  const start = performance.now();
  let prev = el.getBoundingClientRect();
  await sleep(70);
  while (performance.now() - start < maxMs) {
    const cur = el.getBoundingClientRect();
    if (Math.abs(cur.top - prev.top) < 1 && Math.abs(cur.left - prev.left) < 1 && Math.abs(cur.width - prev.width) < 1) {
      return cur;
    }
    prev = cur;
    await sleep(80);
  }
  return el.getBoundingClientRect();
}

/**
 * D-048: waits for a smooth scroll to actually finish before a target rect is measured.
 * settleRect alone could catch a brief pause mid-scroll and return a rect far outside the viewport,
 * which made the mascot give up on a valid target and park at its corner with nothing highlighted.
 */
async function waitForScrollSettle(targetTop: number | null, maxMs: number, stillActive: () => boolean): Promise<void> {
  if (targetTop === null) return;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const goal = clamp(targetTop, 0, maxScroll);
  const start = performance.now();
  let lastY = window.scrollY;
  let quiet = 0;
  await sleep(60);
  while (performance.now() - start < maxMs && stillActive()) {
    const y = window.scrollY;
    if (Math.abs(y - goal) <= 2) return;
    if (Math.abs(y - lastY) < 0.5) {
      quiet += 1;
      // Several quiet checks in a row means the scroll has stopped (page end, user took over, etc.).
      if (quiet >= 7) return;
    } else {
      quiet = 0;
    }
    lastY = y;
    await sleep(50);
  }
}

function boxFromRect(rect: DOMRect, vw: number, vh: number): { x: number; y: number; w: number; h: number } {
  const pad = 6;
  const x = Math.max(4, rect.left - pad);
  const y = Math.max(4, rect.top - pad);
  const w = Math.min(vw - x - 4, rect.width + pad * 2);
  const h = Math.min(vh - y - 4, rect.height + pad * 2);
  return { x, y, w, h };
}

function mascotSpotForBox(box: { x: number; y: number; w: number; h: number }, vw: number, vh: number, bubble: number): { x: number; y: number } {
  let bx = box.x + box.w + 14;
  if (bx + bubble > vw - 6) bx = box.x - bubble - 14;
  if (bx < 6) bx = vw - bubble - 14;
  bx = clamp(bx, 8, Math.max(8, vw - bubble - 8));
  let by = box.y + box.h * 0.32 - bubble / 2;
  by = clamp(by, 8, Math.max(8, vh - bubble - 8));
  return { x: bx, y: by };
}

function toChatMessages(session: GuideHistorySession): ChatMsg[] {
  return session.messages.map((m, i) => ({ id: i + 1, role: m.role, content: m.content, error: false }));
}

function isTourStep(v: unknown): v is GuideTourStep {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return typeof s.path === 'string' && s.path.startsWith('/') && typeof s.title === 'string' && typeof s.text === 'string';
}

function isAdminRoute(path: string): boolean {
  return path === '/admin' || path.startsWith('/admin/');
}

/**
 * T3 Guide - global floating help mascot, chat panel, local history and guided tour (D-046, D-047).
 * Mounted once in the root layout so the character stays alive across client-side navigations.
 * Chat requests send the browser bearer token (if any); the server resolves the role and never trusts client role fields.
 * The guided tour comes from /api/guide/context, already scoped server-side to the verified role.
 */
export default function GuideWidget() {
  const router = useRouter();
  const pathname = usePathname() || '/';

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [role, setRole] = useState<GuideRole>('guest');
  const [greeting, setGreeting] = useState(DEFAULT_GREETING);
  const [modeLabel, setModeLabel] = useState('Public guide');
  const [emotion, setEmotionState] = useState<GuideEmotion>('idle');
  const [pointing, setPointing] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [glide, setGlide] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [mechPos, setMechPos] = useState({ x: 0, y: 0 });
  const [panelBottom, setPanelBottom] = useState(104);
  const [highlight, setHighlight] = useState<HighlightBox | null>(null);
  const [view, setView] = useState<ViewMode>('chat');
  const [tour, setTour] = useState<TourState | null>(null);
  const [history, setHistory] = useState<GuideHistorySession[]>([]);
  const [sessionId, setSessionId] = useState<string>(() => newSessionId());
  const [nudgeIndex, setNudgeIndex] = useState(0);
  const [nudgeVisible, setNudgeVisible] = useState(false);
  const [tourNav, setTourNav] = useState<{ label: string } | null>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  // D-051: per-message actions (copy on every prompt/reply, edit + delete on prompts) and history delete confirm.
  const [copied, setCopied] = useState<{ id: number; ok: boolean } | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [screenState, setScreenState] = useState<ScreenState>('off');

  const pathnameRef = useRef(pathname);
  const roleRef = useRef<GuideRole>('guest');
  const prevRoleRef = useRef<GuideRole>('guest');
  const roleSyncedByChatRef = useRef(false);
  const emotionRef = useRef<GuideEmotion>('idle');
  const busyRef = useRef(false);
  const pointingRef = useRef(false);
  const messagesRef = useRef<ChatMsg[]>([]);
  const nextIdRef = useRef(1);
  const runSeqRef = useRef(0);
  const runActiveRef = useRef(false);
  const tourActiveRef = useRef(false);
  const tourRef = useRef<GuideTourStep[]>([]);
  const targetLabelsRef = useRef<Record<string, string>>({});
  const emotionTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const sendMessageRef = useRef<((raw: string, opts?: { editId?: number }) => Promise<void>) | null>(null);
  const pickSessionRef = useRef<((s: GuideHistorySession) => void) | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const editRef = useRef<HTMLTextAreaElement | null>(null);
  const confirmDeleteTimerRef = useRef<number | null>(null);
  const sessionIdRef = useRef(sessionId);
  const sessionCreatedRef = useRef<number>(Date.now());
  const sessionRoleRef = useRef<GuideRole>('guest');
  const historyRef = useRef<GuideHistorySession[]>([]);
  const openRef = useRef(false);
  const nudgeIdxRef = useRef(0);
  const viewRef = useRef<ViewMode>('chat');
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenStateRef = useRef<ScreenState>('off');
  const screenPromptedRef = useRef(false);
  const screenRequestRef = useRef<Promise<boolean> | null>(null);
  const screenShareTokenRef = useRef(0);
  const unmountedRef = useRef(false);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);
  useEffect(() => {
    pointingRef.current = pointing;
  }, [pointing]);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  /** Updates messages state and the synchronous ref together so fast local replies never read stale history. */
  const setMessagesSync = useCallback((updater: ChatMsg[] | ((prev: ChatMsg[]) => ChatMsg[])) => {
    const next = typeof updater === 'function' ? updater(messagesRef.current) : updater;
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const setEmotion = useCallback((next: GuideEmotion) => {
    emotionRef.current = next;
    setEmotionState(next);
  }, []);

  const clearEmotionTimer = useCallback(() => {
    if (emotionTimerRef.current !== null) {
      window.clearTimeout(emotionTimerRef.current);
      emotionTimerRef.current = null;
    }
  }, []);

  const setScreenStateSafe = useCallback((next: ScreenState) => {
    screenStateRef.current = next;
    setScreenState(next);
  }, []);

  /**
   * D-059: stops the active screen share (or cancels a pending picker) immediately.
   * Called on panel close, Stop button, track ended by the browser bar, and unmount.
   */
  const stopScreenShare = useCallback(
    (nextState: ScreenState = 'off') => {
      screenShareTokenRef.current += 1;
      const stream = screenStreamRef.current;
      screenStreamRef.current = null;
      screenRequestRef.current = null;
      stopMediaStream(stream);
      setScreenStateSafe(nextState);
    },
    [setScreenStateSafe],
  );

  /**
   * D-059: asks the browser for screen share. MUST be invoked synchronously from a user gesture
   * (submit / button click) because getDisplayMedia only works with transient user activation.
   */
  const requestScreenShare = useCallback((): Promise<boolean> => {
    if (screenStreamRef.current) return Promise.resolve(true);
    if (screenRequestRef.current) return screenRequestRef.current;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setScreenStateSafe('unavailable');
      return Promise.resolve(false);
    }
    screenPromptedRef.current = true;
    screenShareTokenRef.current += 1;
    const token = screenShareTokenRef.current;
    setScreenStateSafe('requesting');
    let request: Promise<MediaStream>;
    try {
      request = navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 8, max: 15 } },
        audio: false,
      });
    } catch {
      setScreenStateSafe('unavailable');
      return Promise.resolve(false);
    }
    const wrapped = request
      .then((stream) => {
        if (unmountedRef.current || token !== screenShareTokenRef.current) {
          stopMediaStream(stream);
          return false;
        }
        screenStreamRef.current = stream;
        for (const track of stream.getTracks()) {
          track.addEventListener('ended', () => {
            if (screenStreamRef.current !== stream) return;
            screenStreamRef.current = null;
            screenRequestRef.current = null;
            setScreenStateSafe('off');
          });
        }
        setScreenStateSafe('live');
        return true;
      })
      .catch((err: unknown) => {
        if (token !== screenShareTokenRef.current) return false;
        const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
        if (name === 'NotAllowedError' || name === 'AbortError') setScreenStateSafe('denied');
        else if (name === 'NotFoundError' || name === 'NotSupportedError' || name === 'TypeError') setScreenStateSafe('unavailable');
        else setScreenStateSafe('off');
        return false;
      })
      .finally(() => {
        if (token === screenShareTokenRef.current) screenRequestRef.current = null;
      });
    screenRequestRef.current = wrapped;
    return wrapped;
  }, [setScreenStateSafe]);

  const setRoleSafe = useCallback((next: GuideRole) => {
    roleRef.current = next;
    setRole(next);
  }, []);

  const syncHistoryState = useCallback((sessions: GuideHistorySession[]) => {
    historyRef.current = sessions;
    setHistory(sessions);
  }, []);

  /** Persists the active conversation to localStorage (7-day TTL, role-tagged, auto-named from the first question). */
  const saveCurrent = useCallback(
    (msgs: ChatMsg[], roleOverride?: GuideRole) => {
      const clean: ChatMsg[] = msgs
        .filter((m) => !m.error && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
        .map((m) => ({ id: m.id, role: m.role, content: m.content.trim().slice(0, 2000) }))
        .slice(-GUIDE_HISTORY_MAX_MESSAGES);
      if (!clean.some((m) => m.role === 'user')) return;
      const now = Date.now();
      const sessionRole: GuideRole = roleOverride ?? sessionRoleRef.current;
      sessionRoleRef.current = sessionRole;
      const session: GuideHistorySession = {
        id: sessionIdRef.current,
        title: autoSessionTitle(clean, sessionCreatedRef.current),
        createdAt: sessionCreatedRef.current,
        updatedAt: now,
        role: sessionRole,
        messages: clean,
      };
      // Merge against what is actually in storage so other tabs' sessions are not lost.
      const stored = readHistoryStorage();
      const next = upsertSession(stored.length ? stored : historyRef.current, session, now);
      if (writeHistoryStorage(next)) syncHistoryState(next);
      else syncHistoryState(pruneHistory(next, now));
    },
    [syncHistoryState],
  );

  const idleMetrics = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const small = w < 640;
    const desktop = w >= 1024;
    const adminPath = isAdminRoute(pathnameRef.current);
    const size = small ? 64 : 72;
    // Public mobile pages have a fixed bottom action bar; /admin does not.
    const bar = !adminPath && !desktop ? 68 : 0;
    const x = w - size - (small ? 14 : 20);
    const y = h - size - bar - (small ? 14 : 20);
    const mechSize = small ? 50 : 56;
    const mechX = x + size - mechSize;
    // D-060: on phones the help offer sits above the mascot, so the Mechanic bubble moves up above the offer too.
    const mechY = Math.max(8, y - mechSize - 10 - (small ? MECH_PHONE_NUDGE_CLEARANCE : 0));
    return { x, y, size, bar, small, mechSize, mechX, mechY };
  }, []);

  const goIdle = useCallback(() => {
    const m = idleMetrics();
    setPos({ x: Math.max(8, m.x), y: Math.max(8, m.y) });
    setMechPos({ x: m.mechX, y: m.mechY });
    const base = m.bar + m.size + (m.small ? 22 : 30);
    // On /admin during the tour the Mechanic bubble has to stay visible above the mascot (and, on phones, above
    // the help offer), so lift the panel above it.
    const clearMechanic = isAdminRoute(pathnameRef.current) && roleRef.current === 'admin' && tourActiveRef.current;
    setPanelBottom(
      clearMechanic
        ? m.bar + m.size + m.mechSize + (m.small ? 36 + MECH_PHONE_NUDGE_CLEARANCE : 46)
        : base,
    );
    setPlaced(true);
  }, [idleMetrics]);

  const cancelPendingActions = useCallback(() => {
    runSeqRef.current += 1;
    runActiveRef.current = false;
    setHighlight(null);
    setTourNav(null);
    setPointing(false);
  }, []);

  const refreshContext = useCallback(async () => {
    try {
      const token = getAuthToken();
      const res = await fetch('/api/guide/context', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        cache: 'no-store',
      });
      const out = (await res.json().catch(() => ({}))) as Partial<GuideContextResponse> & { error?: string };
      if (!res.ok || !out.ok) return;
      if (out.role === 'admin' || out.role === 'member' || out.role === 'guest') setRoleSafe(out.role);
      if (typeof out.greeting === 'string' && out.greeting) setGreeting(out.greeting);
      if (typeof out.modeLabel === 'string' && out.modeLabel) setModeLabel(out.modeLabel);
      if (Array.isArray(out.tour)) tourRef.current = out.tour.filter(isTourStep).slice(0, 60);
      if (out.targetLabels && typeof out.targetLabels === 'object' && !Array.isArray(out.targetLabels)) {
        const labels: Record<string, string> = {};
        for (const [k, v] of Object.entries(out.targetLabels)) {
          if (typeof v === 'string' && v) labels[k] = v.slice(0, 80);
        }
        targetLabelsRef.current = labels;
      }
    } catch {
      /* keep the public defaults; the chat API still enforces role on the server */
    }
  }, [setRoleSafe]);

  // Initial placement + context sync, and re-sync whenever the client route changes (token may have changed too).
  useEffect(() => {
    if (!tourActiveRef.current) goIdle();
    void refreshContext();
  }, [pathname, goIdle, refreshContext]);

  // Load stored history and keep the 7-day expiry enforced even in a long-lived tab.
  useEffect(() => {
    const load = () => {
      const sessions = readHistoryStorage();
      writeHistoryStorage(sessions);
      syncHistoryState(sessions);
    };
    load();
    const timer = window.setInterval(load, HISTORY_PRUNE_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [syncHistoryState]);

  // Enable the glide transition only after the mascot has snapped to its corner, so it never flies in
  // from the top-left on first paint.
  useEffect(() => {
    const t = window.setTimeout(() => setGlide(true), 160);
    return () => window.clearTimeout(t);
  }, []);

  // Viewport size for positioning the speech bubble next to the mascot while it is pointing.
  useEffect(() => {
    const sync = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    const onResize = () => {
      if (!pointingRef.current && !runActiveRef.current) goIdle();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [goIdle]);

  // Manual navigation clears any leftover highlight/mascot position (our own navigation runs are exempt).
  useEffect(() => {
    if (runActiveRef.current) return;
    setHighlight(null);
    if (pointingRef.current) {
      setPointing(false);
      setEmotion('idle');
    }
    if (!tourActiveRef.current) goIdle();
  }, [pathname, goIdle, setEmotion]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (emotionTimerRef.current !== null) window.clearTimeout(emotionTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (confirmDeleteTimerRef.current !== null) window.clearTimeout(confirmDeleteTimerRef.current);
      runSeqRef.current += 1;
      // D-059: never leave a screen share running after the widget unmounts.
      screenShareTokenRef.current += 1;
      stopMediaStream(screenStreamRef.current);
      screenStreamRef.current = null;
      screenRequestRef.current = null;
    };
  }, []);

  // D-051: focus the inline prompt editor as soon as it opens (cursor at the end).
  useEffect(() => {
    if (editingId === null) return;
    const el = editRef.current;
    if (!el) return;
    el.focus();
    const end = el.value.length;
    try {
      el.setSelectionRange(end, end);
    } catch {
      /* ignore */
    }
  }, [editingId]);

  // Keep the conversation scrolled to the newest message.
  useEffect(() => {
    if (!open || view !== 'chat') return;
    const box = listRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [open, view, messages, busy, greeting]);

  // Proactive help offer beside the mascot while the panel is closed (never while pointing).
  // D-048: once shown it stays on screen and rotates its text in place, so there is never a blank gap.
  useEffect(() => {
    if (open || pointing || !placed) {
      setNudgeVisible(false);
      return;
    }
    let cancelled = false;
    let firstTimer = 0;
    let rotateTimer = 0;
    const rotate = () => {
      if (cancelled) return;
      nudgeIdxRef.current += 1;
      setNudgeIndex(nudgeIdxRef.current % PROACTIVE_NUDGES.length);
      rotateTimer = window.setTimeout(rotate, NUDGE_ROTATE_MS);
    };
    firstTimer = window.setTimeout(() => {
      if (cancelled) return;
      setNudgeIndex(nudgeIdxRef.current % PROACTIVE_NUDGES.length);
      setNudgeVisible(true);
      rotateTimer = window.setTimeout(rotate, NUDGE_ROTATE_MS);
    }, NUDGE_FIRST_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(firstTimer);
      window.clearTimeout(rotateTimer);
    };
  }, [open, pointing, placed]);

  // Auto-grow the guide textarea: wraps long text, grows to a cap, then scrolls vertically only.
  const resizeInput = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const full = el.scrollHeight;
    const next = clamp(full, 42, MAX_INPUT_HEIGHT);
    el.style.height = `${next}px`;
    el.style.overflowY = full > MAX_INPUT_HEIGHT ? 'auto' : 'hidden';
    el.scrollTop = full > MAX_INPUT_HEIGHT ? el.scrollTop : 0;
  }, []);

  useEffect(() => {
    if (open && view === 'chat') resizeInput();
  }, [input, open, view, pointing, resizeInput]);

  /* ── Guided tour (server-scoped steps) ─────────────────────────── */

  const finishTour = useCallback(() => {
    tourActiveRef.current = false;
    runSeqRef.current += 1;
    runActiveRef.current = false;
    setTour(null);
    setTourNav(null);
    setHighlight(null);
    setPointing(false);
    setView('chat');
    setMessagesSync((prev) => [
      ...prev,
      {
        id: nextIdRef.current++,
        role: 'assistant',
        content:
          "That's the full tour! Need help with anything else? Just ask and I'll take you straight there. You can replay the walkthrough anytime with Tour.",
      },
    ]);
    saveCurrent(messagesRef.current);
    clearEmotionTimer();
    setEmotion('celebrate');
    goIdle();
    emotionTimerRef.current = window.setTimeout(() => {
      emotionTimerRef.current = null;
      if (!busyRef.current && !pointingRef.current) setEmotion('idle');
    }, 2600);
  }, [clearEmotionTimer, goIdle, saveCurrent, setEmotion, setMessagesSync]);

  /**
   * D-048: teaches navigation by example - highlights the real header tab, waits so the user sees it,
   * flashes a press effect on it and taps it (opening the mobile menu first when the desktop nav is hidden).
   * Returns true once the destination path is reached; false when no header nav is on screen (caller falls back to routing).
   */
  const demoHeaderNav = useCallback(
    async (
      nav: { id: string; label: string; path: string },
      label: string,
      stillActive: () => boolean,
    ): Promise<boolean> => {
      let openedMenu = false;
      let navigated = false;
      const usable = (el: HTMLElement | null): el is HTMLElement => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const s = window.getComputedStyle(el);
        return r.width > 4 && r.height > 4 && s.display !== 'none' && s.visibility !== 'hidden';
      };
      try {
        let tab = findTarget(`nav-${nav.id}`);
        if (!usable(tab)) {
          const toggle = findTarget('nav-toggle');
          if (!usable(toggle)) return false;
          toggle.click();
          openedMenu = true;
          tab = await waitForVisibleTarget(`nav-m-${nav.id}`, 1600, stillActive);
        }
        if (!stillActive() || !usable(tab)) return false;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const box = boxFromRect(tab.getBoundingClientRect(), vw, vh);
        if (box.w < 8 || box.h < 8) return false;
        const reduce = prefersReducedMotion();
        setTourNav({ label: nav.label });
        setHighlight({ ...box, label, annotation: true, labelBelow: true });
        setPointing(true);
        setEmotion('point');
        setPos(mascotSpotForBox(box, vw, vh, idleMetrics().size));
        await sleep(reduce ? 900 : 1900);
        if (!stillActive()) return false;
        tab.setAttribute('data-guide-click', 'true');
        await sleep(reduce ? 140 : 440);
        if (!stillActive()) return false;
        tab.click();
        navigated = true;
        window.setTimeout(() => tab.removeAttribute('data-guide-click'), 520);
        const start = Date.now();
        while (Date.now() - start < 9000 && stillActive() && pathnameRef.current !== nav.path) await sleep(110);
        if (!stillActive()) return false;
        if (pathnameRef.current !== nav.path) return false;
        await sleep(300);
        return true;
      } finally {
        if (openedMenu && !navigated) {
          const toggle = findTarget('nav-toggle');
          if (toggle && toggle.getAttribute('aria-expanded') === 'true') toggle.click();
        }
        setTourNav(null);
      }
    },
    [idleMetrics, setEmotion],
  );

  const runTourStep = useCallback(
    async (index: number) => {
      const steps = tourRef.current;
      const step = steps[index];
      if (!step || !tourActiveRef.current) return;
      runSeqRef.current += 1;
      const seq = runSeqRef.current;
      runActiveRef.current = true;
      const stillActive = () => runSeqRef.current === seq && tourActiveRef.current;
      setHighlight(null);
      setTourNav(null);
      // Keep the mascot parked (pointing stays true between steps) so the speech bubble does not flicker.
      setEmotion(step.emotion || 'thinking');
      // If a stop cannot be pointed at, bring the mascot home (the side panel returns with the step text)
      // instead of leaving the speech bubble parked at the corner with nothing highlighted.
      const parkHome = () => {
        setHighlight(null);
        setPointing(false);
        goIdle();
      };
      try {
        if (step.path && step.path !== pathnameRef.current) {
          const nav = HEADER_NAV[step.path];
          const demoed = nav
            ? await demoHeaderNav(
                { ...nav, path: step.path },
                `Step ${index + 1}/${steps.length} · Tap “${nav.label}”`,
                stillActive,
              )
            : false;
          if (!stillActive()) return;
          if (!demoed) {
            router.push(step.path);
            const start = Date.now();
            while (Date.now() - start < 9000 && pathnameRef.current !== step.path && stillActive()) await sleep(110);
            await sleep(420);
          }
          if (!stillActive()) return;
          setHighlight(null);
        }
        if (step.tab && roleRef.current === 'admin') {
          window.dispatchEvent(new CustomEvent('t3-guide:admin-tab', { detail: { tab: step.tab } }));
          await sleep(700);
        }
        if (!stillActive()) return;
        if (!step.targetId) {
          setEmotion(step.emotion || 'wave');
          parkHome();
          return;
        }
        // Defense in depth: admin targets are only ever highlighted for the server-verified admin role.
        if (roleRef.current !== 'admin' && step.targetId.startsWith('admin-')) {
          parkHome();
          return;
        }
        const el = await waitForVisibleTarget(step.targetId, 9000, stillActive);
        if (!stillActive()) return;
        if (!el) {
          setEmotion('thinking');
          parkHome();
          return;
        }
        const reduce = prefersReducedMotion();
        const r0 = el.getBoundingClientRect();
        const offset = step.scrollBlock === 'center' ? Math.max(80, (window.innerHeight - r0.height) / 2) : 104;
        const top = Math.max(0, window.scrollY + r0.top - offset);
        window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
        await waitForScrollSettle(reduce ? null : top, 4200, stillActive);
        if (!stillActive()) return;
        const rect = await settleRect(el, reduce ? 180 : 600);
        if (!stillActive()) return;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const box = boxFromRect(rect, vw, vh);
        if (box.w < 8 || box.h < 8) {
          parkHome();
          return;
        }
        const bubble = idleMetrics().size;
        const spot = mascotSpotForBox(box, vw, vh, bubble);
        const labelText = targetLabelsRef.current[step.targetId] || step.title;
        setHighlight({ ...box, label: `Step ${index + 1}/${steps.length} · ${labelText}`, annotation: true });
        setPointing(true);
        setEmotion(step.emotion || 'point');
        setPos(spot);
      } finally {
        if (runSeqRef.current === seq) runActiveRef.current = false;
      }
    },
    [demoHeaderNav, goIdle, idleMetrics, router, setEmotion],
  );

  const goToTourStep = useCallback(
    (nextIndex: number) => {
      const steps = tourRef.current;
      if (nextIndex < 0) return;
      if (nextIndex >= steps.length) {
        finishTour();
        return;
      }
      setTour({ index: nextIndex, total: steps.length });
      void runTourStep(nextIndex);
    },
    [finishTour, runTourStep],
  );

  const stopTour = useCallback(
    (showChat = true) => {
      if (!tourActiveRef.current) return;
      tourActiveRef.current = false;
      runSeqRef.current += 1;
      runActiveRef.current = false;
      setTour(null);
      setTourNav(null);
      setHighlight(null);
      setPointing(false);
      setEmotion('idle');
      if (showChat) setView('chat');
      goIdle();
    },
    [goIdle, setEmotion],
  );

  const startTour = useCallback(async () => {
    if (busyRef.current) return;
    let steps = tourRef.current;
    if (!steps.length) {
      await refreshContext();
      steps = tourRef.current;
    }
    if (!steps.length) {
      // Feedback instead of a silent no-op when the tour list cannot be loaded (e.g. offline or rate-limited).
      setMessagesSync((prev) => [
        ...prev,
        {
          id: nextIdRef.current++,
          role: 'assistant',
          content: "I couldn't load the tour just now. Please tap Tour again in a moment.",
          error: false,
        },
      ]);
      return;
    }
    clearEmotionTimer();
    runSeqRef.current += 1;
    runActiveRef.current = false;
    setHighlight(null);
    setPointing(false);
    setView('chat');
    setOpen(true);
    tourActiveRef.current = true;
    goIdle();
    setTour({ index: 0, total: steps.length });
    setEmotion(steps[0].emotion || 'point');
    setMessagesSync((prev) => [
      ...prev,
      {
        id: nextIdRef.current++,
        role: 'assistant',
        content: `Tour started - ${steps.length} stops. I'll move around the site and highlight each feature. Use Next, Back or Stop below.`,
      },
    ]);
    saveCurrent(messagesRef.current);
    window.setTimeout(() => {
      if (tourActiveRef.current) void runTourStep(0);
    }, 80);
  }, [clearEmotionTimer, goIdle, refreshContext, runTourStep, saveCurrent, setEmotion, setMessagesSync]);

  /* ── Chat answers → page actions ───────────────────────────────── */

  const performActions = useCallback(
    async (actions: GuideAction[], seq: number) => {
      const usable = actions.filter((a) => a && typeof a === 'object').slice(0, MAX_ACTIONS);
      if (!usable.length) return;
      runActiveRef.current = true;
      const stillActive = () => runSeqRef.current === seq;
      try {
        for (const action of usable) {
          if (!stillActive()) return;
          if (action.type === 'NAVIGATE') {
            const path = typeof action.path === 'string' ? action.path : '';
            // Defense in depth: the server already allow-lists paths, but the browser also refuses admin
            // routes for anyone who is not in server-verified admin mode.
            const adminPath = isAdminRoute(path);
            if (path.startsWith('/') && path !== pathnameRef.current && (!adminPath || roleRef.current === 'admin')) {
              const nav = HEADER_NAV[path];
              const demoed = nav
                ? await demoHeaderNav({ ...nav, path }, `Tap “${nav.label}” in the top menu`, stillActive)
                : false;
              if (!stillActive()) return;
              if (demoed) {
                setHighlight(null);
              } else {
                router.push(path);
                await sleep(450);
              }
            } else {
              await sleep(450);
            }
            continue;
          }
          if (action.type === 'SCROLL_TO' || action.type === 'HIGHLIGHT') {
            const targetId = typeof action.targetId === 'string' ? action.targetId : '';
            if (!targetId) continue;
            if (roleRef.current !== 'admin' && targetId.startsWith('admin-')) continue;
            // Defense in depth: only verified admin sessions can switch admin tabs.
            if (roleRef.current === 'admin') {
              const tab = adminTabForTarget(targetId);
              if (tab) window.dispatchEvent(new CustomEvent('t3-guide:admin-tab', { detail: { tab } }));
            }
            // Generous timeout: after a client-side NAVIGATE the destination chunk may still be loading.
            const el = await waitForVisibleTarget(targetId, 8000, stillActive);
            if (!el || !stillActive()) continue;
            const reduce = prefersReducedMotion();
            const r0 = el.getBoundingClientRect();
            const centerGoal = Math.max(0, window.scrollY + r0.top + r0.height / 2 - window.innerHeight / 2);
            el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
            await waitForScrollSettle(reduce ? null : centerGoal, 4200, stillActive);
            if (!stillActive()) continue;
            const rect = await settleRect(el, reduce ? 140 : 600);
            if (!stillActive()) continue;

            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const box = boxFromRect(rect, vw, vh);
            if (box.w < 8 || box.h < 8) continue;
            const spot = mascotSpotForBox(box, vw, vh, idleMetrics().size);

            setHighlight({ ...box, label: 'T3 Guide is pointing here' });
            setEmotion('point');
            setPointing(true);
            setPos(spot);

            const duration =
              action.type === 'HIGHLIGHT' ? clamp(Math.round(Number(action.durationMs) || 4000), 1500, 10000) : 2400;
            await sleep(duration);
            if (!stillActive()) return;
            setHighlight(null);
            setPointing(false);
            setEmotion('idle');
            goIdle();
            await sleep(180);
          }
        }
      } finally {
        if (runSeqRef.current === seq) {
          runActiveRef.current = false;
          setHighlight(null);
          setPointing(false);
          if (emotionRef.current === 'point' || emotionRef.current === 'thinking') setEmotion('idle');
          goIdle();
        }
      }
    },
    [demoHeaderNav, goIdle, idleMetrics, router, setEmotion],
  );

  const sendMessage = useCallback(
    async (raw: string, opts?: { editId?: number }) => {
      const text = raw.trim().slice(0, 1000);
      if (!text || busyRef.current) return;
      if (tourActiveRef.current) stopTour(false);

      // D-051: editing a prompt keeps the messages before it, swaps in the edited prompt and asks again. Its old
      // reply and any later turns are dropped (the edit box warns about this before saving). A normal send appends.
      const editId = typeof opts?.editId === 'number' ? opts.editId : null;
      let editIndex = -1;
      if (editId !== null) {
        editIndex = messagesRef.current.findIndex((m) => m.id === editId && m.role === 'user');
        if (editIndex < 0) return;
      }

      // D-059: on the first question after opening, ask (from this user gesture) to see the screen like a
      // screen share. If the browser/user declines, the question still goes through with the page text snapshot.
      let sharePromise: Promise<boolean> | null = null;
      if (
        !screenPromptedRef.current &&
        !screenStreamRef.current &&
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getDisplayMedia === 'function'
      ) {
        const activation = navigator.userActivation;
        if (!activation || activation.isActive) sharePromise = requestScreenShare();
      }

      setView('chat');
      const base = editId !== null ? messagesRef.current.slice(0, editIndex) : messagesRef.current;
      const history = base
        .filter((m) => !m.error)
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 400) }));

      clearEmotionTimer();
      cancelPendingActions();
      // D-048: asking from the speech bubble brings the mascot home, which reopens the full chat panel.
      goIdle();
      const userMsg: ChatMsg =
        editId !== null ? { id: editId, role: 'user', content: text } : { id: nextIdRef.current++, role: 'user', content: text };
      setEditingId(null);
      setEditText('');
      if (editId !== null) {
        setMessagesSync((prev) => {
          const at = prev.findIndex((m) => m.id === editId);
          return at < 0 ? [...prev, userMsg] : [...prev.slice(0, at), userMsg];
        });
      } else {
        setMessagesSync((prev) => [...prev, userMsg]);
      }
      saveCurrent(messagesRef.current);
      setInput('');
      busyRef.current = true;
      setBusy(true);
      setEmotion('thinking');

      try {
        const token = getAuthToken();
        // D-059: capture one screenshot from the shared screen (if permitted) plus a text snapshot of this page.
        let screenImage: string | undefined;
        if (sharePromise) await sharePromise;
        if (screenStreamRef.current) {
          const shot = await captureScreenFrame(screenStreamRef.current);
          if (shot) screenImage = shot;
        }
        const screenText = collectVisiblePageText();
        const res = await fetch('/api/guide/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            message: text,
            path: pathnameRef.current,
            history,
            ...(screenImage ? { screenImage } : {}),
            ...(screenText ? { screenText } : {}),
          }),
        });
        const out = (await res.json().catch(() => ({}))) as Partial<GuideChatResponse> & { error?: string };
        if (!res.ok || !out.ok || typeof out.reply !== 'string') {
          const msg = out.error || 'T3 Guide could not answer right now. Please try again or call the gym on 086034 26251.';
          setMessagesSync((prev) => [...prev, { id: nextIdRef.current++, role: 'assistant', content: msg, error: true }]);
          setEmotion('idle');
          return;
        }
        setMessagesSync((prev) => [...prev, { id: nextIdRef.current++, role: 'assistant', content: out.reply as string }]);

        const nextRole: GuideRole = out.role === 'admin' || out.role === 'member' || out.role === 'guest' ? out.role : roleRef.current;
        if (nextRole !== roleRef.current) {
          // The server-verified role differs from what this tab last knew: re-tag the active session before switching.
          saveCurrent(messagesRef.current, nextRole);
          roleSyncedByChatRef.current = true;
          setRoleSafe(nextRole);
          void refreshContext();
        } else {
          saveCurrent(messagesRef.current, nextRole);
        }
        const nextEmotion: GuideEmotion = EMOTIONS.includes(out.emotion as GuideEmotion) ? (out.emotion as GuideEmotion) : 'idle';
        setEmotion(nextEmotion);
        if (nextEmotion === 'wave' || nextEmotion === 'celebrate') {
          emotionTimerRef.current = window.setTimeout(() => {
            emotionTimerRef.current = null;
            if (!busyRef.current && !pointingRef.current) setEmotion('idle');
          }, 2800);
        } else if (nextEmotion === 'idle') {
          setPointing(false);
          goIdle();
        }

        if (out.startTour) {
          busyRef.current = false;
          setBusy(false);
          await startTour();
          return;
        }

        const actions = Array.isArray(out.actions) ? (out.actions as GuideAction[]) : [];
        if (actions.length) {
          const seq = runSeqRef.current + 1;
          runSeqRef.current = seq;
          void performActions(actions, seq);
        } else {
          goIdle();
        }
      } catch {
        setMessagesSync((prev) => [
          ...prev,
          {
            id: nextIdRef.current++,
            role: 'assistant',
            content: 'Network error - I could not reach the guide service. Check your connection and try again, or call the gym on 086034 26251.',
            error: true,
          },
        ]);
        setEmotion('idle');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [cancelPendingActions, clearEmotionTimer, goIdle, performActions, refreshContext, requestScreenShare, saveCurrent, setEmotion, setMessagesSync, setRoleSafe, startTour, stopTour],
  );

  // Stable ref so the custom-event listener can call the latest sendMessage without re-subscribing.
  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  /* ── D-051: copy, edit and delete on chat messages ─────────────── */

  const copyMessage = useCallback(async (id: number, text: string) => {
    const ok = await copyTextToClipboard(text);
    setCopied({ id, ok });
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(null);
    }, 1700);
  }, []);

  const startEdit = useCallback((m: ChatMsg) => {
    if (busyRef.current || m.role !== 'user') return;
    setEditingId(m.id);
    setEditText(m.content);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditText('');
  }, []);

  const saveEdit = useCallback(
    (id: number) => {
      if (editingId !== id || busyRef.current || !editText.trim()) return;
      void sendMessage(editText, { editId: id });
    },
    [editText, editingId, sendMessage],
  );

  /* ── Sessions: new chat, history, loading ──────────────────────── */

  const beginSession = useCallback(
    (roleForSession: GuideRole) => {
      const id = newSessionId();
      sessionIdRef.current = id;
      setSessionId(id);
      sessionCreatedRef.current = Date.now();
      sessionRoleRef.current = roleForSession;
      setMessagesSync([]);
      setInput('');
      setEditingId(null);
      setEditText('');
      setView('chat');
    },
    [setMessagesSync],
  );

  const newChat = useCallback(() => {
    if (busyRef.current) return;
    if (tourActiveRef.current) stopTour(false);
    cancelPendingActions();
    clearEmotionTimer();
    setEmotion('idle');
    beginSession(roleRef.current);
    goIdle();
    window.setTimeout(() => {
      if (window.innerWidth >= 640) inputRef.current?.focus();
    }, 60);
  }, [beginSession, cancelPendingActions, clearEmotionTimer, goIdle, setEmotion, stopTour]);

  const pickSession = useCallback(
    (session: GuideHistorySession) => {
      // Role isolation: a session is only ever shown/loaded for the same server-verified role that created it.
      if (!session || session.role !== roleRef.current) return;
      if (busyRef.current) return;
      if (tourActiveRef.current) stopTour(false);
      cancelPendingActions();
      clearEmotionTimer();
      setEmotion('idle');
      sessionIdRef.current = session.id;
      setSessionId(session.id);
      sessionCreatedRef.current = session.createdAt;
      sessionRoleRef.current = session.role;
      const loaded = toChatMessages(session);
      nextIdRef.current = loaded.reduce((max, m) => Math.max(max, m.id), 0) + 1;
      setMessagesSync(loaded);
      setInput('');
      setEditingId(null);
      setEditText('');
      setView('chat');
      goIdle();
    },
    [cancelPendingActions, clearEmotionTimer, goIdle, setEmotion, setMessagesSync, stopTour],
  );

  useEffect(() => {
    pickSessionRef.current = pickSession;
  }, [pickSession]);

  const deleteSession = useCallback(
    (id: string) => {
      if (confirmDeleteTimerRef.current !== null) {
        window.clearTimeout(confirmDeleteTimerRef.current);
        confirmDeleteTimerRef.current = null;
      }
      setConfirmDeleteId(null);
      const stored = readHistoryStorage();
      const next = pruneHistory(
        stored.filter((s) => s.id !== id),
        Date.now(),
      );
      writeHistoryStorage(next);
      syncHistoryState(next);
      if (id === sessionIdRef.current) {
        cancelPendingActions();
        // D-051: deleting the open chat from the History list keeps the user on the History list.
        const stayInHistory = viewRef.current === 'history';
        beginSession(roleRef.current);
        if (stayInHistory) setView('history');
      }
    },
    [beginSession, cancelPendingActions, syncHistoryState],
  );

  /** D-051: first tap on the trash button asks for confirmation; it resets by itself after 5 s. */
  const askDeleteSession = useCallback((id: string) => {
    setConfirmDeleteId(id);
    if (confirmDeleteTimerRef.current !== null) window.clearTimeout(confirmDeleteTimerRef.current);
    confirmDeleteTimerRef.current = window.setTimeout(() => {
      confirmDeleteTimerRef.current = null;
      setConfirmDeleteId(null);
    }, 5000);
  }, []);

  /** D-051: deletes a prompt and the reply that belongs to it. When no prompt is left, the chat leaves history too. */
  const removePrompt = useCallback(
    (id: number) => {
      if (busyRef.current) return;
      const current = messagesRef.current;
      if (!current.some((m) => m.id === id && m.role === 'user')) return;
      const next = removePromptTurn(current, id);
      if (editingId === id) {
        setEditingId(null);
        setEditText('');
      }
      if (!next.some((m) => m.role === 'user')) {
        deleteSession(sessionIdRef.current);
        return;
      }
      setMessagesSync(next);
      saveCurrent(next);
    },
    [deleteSession, editingId, saveCurrent, setMessagesSync],
  );

  const openHistory = useCallback(() => {
    if (tourActiveRef.current) stopTour(false);
    setHighlight(null);
    setPointing(false);
    setEmotion('idle');
    goIdle();
    setConfirmDeleteId(null);
    const stored = readHistoryStorage();
    writeHistoryStorage(stored);
    syncHistoryState(stored);
    setView('history');
  }, [goIdle, setEmotion, stopTour, syncHistoryState]);

  // Verified role changed (sign in / sign out / admin session): keep roles strictly separated in the visible chat.
  useEffect(() => {
    const prev = prevRoleRef.current;
    if (prev === role) return;
    prevRoleRef.current = role;
    if (roleSyncedByChatRef.current) {
      // The chat response itself revealed the new role; the session was already re-tagged and saved.
      roleSyncedByChatRef.current = false;
      goIdle();
      return;
    }
    if (tourActiveRef.current) stopTour(false);
    cancelPendingActions();
    if (messagesRef.current.length > 0) {
      beginSession(role);
    } else {
      sessionRoleRef.current = role;
    }
    goIdle();
  }, [role, beginSession, cancelPendingActions, goIdle, stopTour]);

  const openPanel = useCallback(() => {
    cancelPendingActions();
    clearEmotionTimer();
    setEmotion('idle');
    goIdle();
    setOpen(true);
    void refreshContext();
    window.setTimeout(() => {
      if (window.innerWidth >= 640) inputRef.current?.focus();
    }, 140);
  }, [cancelPendingActions, clearEmotionTimer, goIdle, refreshContext, setEmotion]);

  const closePanel = useCallback(() => {
    if (tourActiveRef.current) stopTour(false);
    stopScreenShare();
    // The next time the panel is opened, the first question asks to share the screen again.
    screenPromptedRef.current = false;
    setOpen(false);
  }, [stopScreenShare, stopTour]);

  // Allow other UI (for example a page CTA) to open the guide with an optional question.
  useEffect(() => {
    const onOpenEvent = (event: Event) => {
      const prompt = (event as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (openRef.current && typeof prompt === 'string' && prompt.trim()) {
        void sendMessageRef.current?.(prompt);
        return;
      }
      openPanel();
      if (typeof prompt === 'string' && prompt.trim()) {
        window.setTimeout(() => void sendMessageRef.current?.(prompt), 180);
      }
    };
    const onStorage = () => void refreshContext();
    const onAuthChanged = () => void refreshContext();
    window.addEventListener('t3-guide:open', onOpenEvent);
    window.addEventListener('storage', onStorage);
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      window.removeEventListener('t3-guide:open', onOpenEvent);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, [openPanel, refreshContext]);

  const togglePanel = useCallback(() => {
    // While the mascot is away pointing (speech-bubble mode) a tap on it brings it home and opens the full chat.
    if (pointingRef.current) {
      if (tourActiveRef.current) stopTour(false);
      cancelPendingActions();
      clearEmotionTimer();
      setEmotion('idle');
      goIdle();
      setOpen(true);
      setView('chat');
      void refreshContext();
      return;
    }
    if (open) closePanel();
    else openPanel();
  }, [cancelPendingActions, clearEmotionTimer, closePanel, goIdle, open, openPanel, refreshContext, setEmotion, stopTour]);

  /** Mechanic Agent bubble: jumps to the Mechanic tab and points at the panel. Verified admin on /admin only. */
  const openMechanic = useCallback(() => {
    if (roleRef.current !== 'admin') return;
    if (tourActiveRef.current) stopTour(false);
    setView('chat');
    const seq = runSeqRef.current + 1;
    runSeqRef.current = seq;
    void performActions([{ type: 'HIGHLIGHT', targetId: 'admin-mechanic-panel', durationMs: 3200 }], seq);
  }, [performActions, stopTour]);

  const tourActive = tour !== null;
  const tourStep = tour ? tourRef.current[tour.index] : null;
  const showMechanic = role === 'admin' && isAdminRoute(pathname) && placed && (!open || tourActive);
  const groupedHistory = groupHistoryByDate(
    history.filter((s) => s.role === role),
    Date.now(),
  );
  // D-060: guide-bubble geometry for the help offer. Laptops/desktops (>= 1024px) show it to the left of the
  // mascot (vertical centre); phones/tablets keep it above the mascot. Values match idleMetrics() and update on
  // resize/route change.
  const guideSmall = vp.w > 0 && vp.w < 640;
  const guideDesktop = vp.w >= 1024;
  const guideBar = vp.w > 0 && !guideDesktop && !isAdminRoute(pathname) ? 68 : 0;
  const guideSize = guideSmall ? 64 : 72;
  const guideBottom = guideBar + (guideSmall ? 14 : 20);
  const guideRight = guideSmall ? 14 : 20;
  const rootStyle = {
    '--t3g-panel-bottom': `${panelBottom}px`,
    '--t3g-guide-bottom': `${guideBottom}px`,
    '--t3g-guide-size': `${guideSize}px`,
    '--t3g-guide-right': `${guideRight}px`,
  } as CSSProperties;

  /* D-048: the right-side panel only exists while the mascot is home. While it is away pointing at a target,
     the mascot itself speaks through a speech bubble attached to it (step text or last answer + a prompt box). */
  const panelShown = open && !pointing;
  const speechShown = Boolean(placed) && pointing && (tourActive || open);
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant') || null;
  const speechCopyText = lastAssistant ? lastAssistant.content : greeting;
  const speechCopyId = lastAssistant ? lastAssistant.id : 0;
  const speechCopied = copied?.id === speechCopyId ? copied : null;
  let speechStyle: CSSProperties | null = null;
  let speechBelow = true;
  if (speechShown && vp.w > 0) {
    const size = vp.w < 640 ? 64 : 72;
    const width = Math.min(340, vp.w - 16);
    const left = clamp(pos.x + size - width, 8, Math.max(8, vp.w - width - 8));
    speechBelow = pos.y + size / 2 < vp.h / 2;
    if (speechBelow) {
      const top = clamp(pos.y + size + 10, 8, Math.max(8, vp.h - 180));
      speechStyle = { left, top, width, maxHeight: Math.max(150, Math.min(vp.h * 0.68, vp.h - top - 8)) };
    } else {
      const bottom = clamp(vp.h - pos.y + 10, 8, Math.max(8, vp.h - 180));
      speechStyle = { left, bottom, width, maxHeight: Math.max(150, Math.min(vp.h * 0.68, vp.h - bottom - 8)) };
    }
    (speechStyle as Record<string, string | number>)['--t3g-tail-right'] =
      `${Math.round(clamp(pos.x + size * 0.55 - left - 7, 14, width - 28))}px`;
    (speechStyle as Record<string, string | number>)['--t3g-speech-max'] =
      `${Math.round(Number(speechStyle.maxHeight))}px`;
  }

  const tourCard = tourActive && tour ? (
    <div className="t3g-tour" data-testid="guide-tour-card">
      <div className="t3g-tour-top">
        <span className="t3g-tour-count">
          Step {tour.index + 1} of {tour.total}
        </span>
        <div className="t3g-tour-progress" aria-hidden="true">
          <span style={{ width: `${Math.round(((tour.index + 1) / Math.max(1, tour.total)) * 100)}%` }} />
        </div>
      </div>
      <h3 className="t3g-tour-title" data-testid="guide-tour-title">
        {tourStep?.title || 'Guided tour'}
      </h3>
      <p className="t3g-tour-text" data-testid="guide-tour-text">
        {tourNav ? `Tap “${tourNav.label}” in the top menu — I'll open it for you.` : tourStep?.text || ''}
      </p>
      <p className="t3g-tour-hint">
        {tourNav
          ? 'Watch the top bar - the tab is lit up for you.'
          : "Watch the page - I'm highlighting it now. Use Next when you're ready."}
      </p>
      <div className="t3g-tour-actions">
        <button type="button" className="t3g-tbtn" data-testid="guide-tour-stop" onClick={() => stopTour()}>
          Stop
        </button>
        <span className="t3g-tour-spacer" />
        <button
          type="button"
          className="t3g-tbtn"
          data-testid="guide-tour-prev"
          disabled={tour.index === 0}
          onClick={() => goToTourStep(tour.index - 1)}
        >
          <ChevronLeft size={14} aria-hidden /> Back
        </button>
        <button
          type="button"
          className="t3g-tbtn t3g-tbtn-primary"
          data-testid="guide-tour-next"
          onClick={() => goToTourStep(tour.index + 1)}
        >
          {tour.index + 1 >= tour.total ? 'Finish' : 'Next'} <ChevronRight size={14} aria-hidden />
        </button>
      </div>
    </div>
  ) : null;

  // D-059: visible screen-share status/control, right where the user asks their question.
  const screenBar =
    screenState === 'live' ? (
      <div className="t3g-screen-bar" data-live="true" data-testid="guide-screen-bar" data-screen-state="live">
        <span className="t3g-screen-status" data-testid="guide-screen-status">
          <span className="t3g-screen-dot" aria-hidden="true" />
          Screen visible to Guide
        </span>
        <button type="button" className="t3g-screen-action" data-testid="guide-screen-stop" onClick={() => stopScreenShare()}>
          <ScreenShareOff size={12} aria-hidden /> Stop
        </button>
      </div>
    ) : (
      <div className="t3g-screen-bar" data-live="false" data-testid="guide-screen-bar" data-screen-state={screenState}>
        <button
          type="button"
          className="t3g-screen-action t3g-screen-action-soft"
          data-testid="guide-screen-share"
          disabled={screenState === 'requesting'}
          onClick={() => void requestScreenShare()}
        >
          <MonitorUp size={12} aria-hidden /> {screenState === 'requesting' ? 'Waiting for screen...' : 'Share screen'}
        </button>
        <span className="t3g-screen-note" data-testid="guide-screen-note">
          {screenState === 'unavailable'
            ? "Screen share isn't available in this browser - I can still read this page."
            : screenState === 'denied'
              ? 'Screen not shared - I can still read this page.'
              : 'Optional: let me see your screen, like a screen share.'}
        </span>
      </div>
    );

  const composer = (
    <form
      className="t3g-form"
      onSubmit={(e) => {
        e.preventDefault();
        void sendMessage(input);
      }}
    >
      <textarea
        ref={inputRef}
        className="t3g-input"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            if (e.nativeEvent.isComposing) return;
            e.preventDefault();
            void sendMessage(input);
          }
        }}
        rows={1}
        placeholder={role === 'admin' ? 'Ask about the admin panel, Mechanic or this screen…' : 'Ask about plans, trials, or what is on your screen…'}
        maxLength={1000}
        autoComplete="off"
        enterKeyHint="send"
        aria-label="Ask T3 Guide"
        data-testid="guide-input"
        disabled={busy}
      />
      <button type="submit" className="t3g-send" disabled={busy || !input.trim()} aria-label="Send question">
        <ArrowUp size={18} aria-hidden />
      </button>
    </form>
  );

  return (
    <div className="t3g-root" data-role={role} data-open={open ? 'true' : 'false'} data-tour={tourActive ? 'true' : 'false'} style={rootStyle}>
      {highlight ? (
        <div
          className="t3g-highlight"
          data-visible="true"
          data-big={highlight.annotation || highlight.w >= 280 ? 'true' : 'false'}
          data-annotation={highlight.annotation ? 'true' : 'false'}
          style={{
            transform: `translate3d(${highlight.x}px, ${highlight.y}px, 0)`,
            width: `${highlight.w}px`,
            height: `${highlight.h}px`,
          }}
          aria-hidden="true"
        >
          <span
            className="t3g-highlight-label"
            style={
              highlight.labelBelow
                ? { top: 'calc(100% + 8px)', bottom: 'auto', left: '50%', transform: 'translateX(-50%)' }
                : highlight.annotation && highlight.h < 150 && highlight.y > 52
                  ? { top: 'auto', bottom: 'calc(100% + 8px)', left: 0 }
                  : undefined
            }
          >
            {highlight.label}
          </span>
        </div>
      ) : null}

      {placed && !open ? (
        <button
          type="button"
          className="t3g-nudge"
          data-testid="guide-nudge"
          data-visible={nudgeVisible ? 'true' : 'false'}
          tabIndex={nudgeVisible ? 0 : -1}
          onClick={openPanel}
        >
          <span key={nudgeIndex % PROACTIVE_NUDGES.length} className="t3g-nudge-text">
            {PROACTIVE_NUDGES[nudgeIndex % PROACTIVE_NUDGES.length]}
          </span>
        </button>
      ) : null}

      <button
        type="button"
        className="t3g-bubble"
        data-testid="guide-bubble"
        data-guide-bubble="true"
        data-ready={placed ? 'true' : 'false'}
        data-glide={glide ? 'true' : 'false'}
        data-open={open ? 'true' : 'false'}
        data-pointing={pointing ? 'true' : 'false'}
        data-emotion={emotion}
        data-busy={busy ? 'true' : 'false'}
        aria-label={panelShown ? 'Close T3 Guide help' : 'Open T3 Guide help'}
        aria-expanded={panelShown}
        aria-controls={panelShown ? 't3-guide-panel' : 't3-guide-speech'}
        onClick={togglePanel}
        style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      >
        <span className="t3g-bubble-inner">
          <span className="t3g-bubble-pulse" aria-hidden="true" />
          <Mascot emotion={emotion} busy={busy} />
        </span>
        <span className="t3g-bubble-tip" aria-hidden="true">
          {open ? 'Close T3 Guide' : 'Ask T3 Guide'}
        </span>
      </button>

      {speechShown && speechStyle ? (
        <section
          id="t3-guide-speech"
          className="t3g-speech"
          role="dialog"
          aria-label="T3 Guide"
          data-testid="guide-speech"
          data-side={speechBelow ? 'below' : 'above'}
          data-tour={tourActive ? 'true' : 'false'}
          data-for={tourActive ? 'tour' : 'chat'}
          style={speechStyle}
        >
          <div className="t3g-speech-inner">
            {tourActive && tour ? (
              tourCard
            ) : (
              <div className="t3g-speech-body" data-guide-speech="true">
                {busy ? (
                  <span className="t3g-typing" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                ) : (
                  <>
                    <p className="t3g-speech-msg" data-guide-message="assistant">
                      {speechCopyText}
                    </p>
                    <div className="t3g-msg-tools t3g-speech-tools">
                      <button
                        type="button"
                        className="t3g-tool"
                        data-testid="guide-speech-copy"
                        data-guide-action="copy"
                        data-copied={speechCopied ? (speechCopied.ok ? 'true' : 'failed') : undefined}
                        aria-label={speechCopied ? (speechCopied.ok ? 'Copied' : 'Copy failed') : 'Copy reply'}
                        title="Copy reply"
                        onClick={() => void copyMessage(speechCopyId, speechCopyText)}
                      >
                        {speechCopied?.ok ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
                        {speechCopied ? <span>{speechCopied.ok ? 'Copied' : 'Copy failed'}</span> : null}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {screenState === 'live' || (!tourActive && view === 'chat') ? screenBar : null}
            {composer}
          </div>
        </section>
      ) : null}

      {showMechanic ? (
        <button
          type="button"
          className="t3g-mech-bubble"
          data-testid="mechanic-bubble"
          data-guide-id="admin-mechanic-bubble"
          data-ready={placed ? 'true' : 'false'}
          data-glide={glide ? 'true' : 'false'}
          aria-label="Open the Mechanic Agent health check"
          onClick={openMechanic}
          style={{ transform: `translate3d(${mechPos.x}px, ${mechPos.y}px, 0)` }}
        >
          <span className="t3g-mech-inner">
            <span className="t3g-mech-pulse" aria-hidden="true" />
            <Wrench size={22} aria-hidden />
          </span>
          <span className="t3g-bubble-tip t3g-mech-tip" aria-hidden="true">
            Mechanic Agent
          </span>
        </button>
      ) : null}

      {panelShown ? (
        <section
          id="t3-guide-panel"
          className="t3g-panel"
          role="dialog"
          aria-label="T3 Guide help"
          data-testid="guide-panel"
          data-view={view}
          data-tour={tourActive ? 'true' : 'false'}
        >
          <header className="t3g-panel-head">
            <div className="t3g-head-top">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="t3g-mini" data-busy={busy ? 'true' : 'false'} aria-hidden="true">
                  <Mascot emotion={emotion} busy={busy} />
                </span>
                <div className="min-w-0">
                  <h2 className="t3g-title">T3 Guide</h2>
                  <p className="t3g-mode">{modeLabel}</p>
                </div>
              </div>
              <button type="button" className="t3g-icon-btn" onClick={closePanel} aria-label="Close T3 Guide">
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className="t3g-head-actions" role="toolbar" aria-label="Guide options">
              <button
                type="button"
                className="t3g-hbtn t3g-hbtn-tour"
                data-testid="guide-tour"
                data-active={tourActive ? 'true' : 'false'}
                disabled={busy}
                onClick={() => void startTour()}
              >
                <Play size={13} aria-hidden /> Tour
              </button>
              <button type="button" className="t3g-hbtn" data-testid="guide-new-chat" disabled={busy} onClick={newChat}>
                <SquarePen size={13} aria-hidden /> New chat
              </button>
              <button
                type="button"
                className="t3g-hbtn"
                data-testid="guide-history"
                data-active={view === 'history' ? 'true' : 'false'}
                aria-pressed={view === 'history'}
                onClick={() => (view === 'history' ? setView('chat') : openHistory())}
              >
                <HistoryIcon size={13} aria-hidden /> History
              </button>
            </div>
          </header>

          {screenState === 'live' || (!tourActive && view === 'chat') ? screenBar : null}

          {view === 'history' ? (
            <div className="t3g-history" data-testid="guide-history-view">
              <div className="t3g-history-head">
                <button type="button" className="t3g-history-back" data-testid="guide-history-back" onClick={() => setView('chat')}>
                  <ChevronLeft size={14} aria-hidden /> Back to chat
                </button>
                <span className="t3g-history-note">Saved on this device for 7 days</span>
              </div>
              {groupedHistory.length === 0 ? (
                <p className="t3g-history-empty" data-testid="guide-history-empty">
                  No chats yet. Ask a question and it will appear here for 7 days, then clear itself automatically.
                </p>
              ) : (
                groupedHistory.map((group) => (
                  <section key={group.key} className="t3g-history-group" data-date-group={group.key} data-testid="guide-history-group">
                    <h3 className="t3g-history-date">{group.label}</h3>
                    <ul className="t3g-history-list">
                      {group.sessions.map((s) => (
                        <li key={s.id} className="t3g-history-item" data-active={s.id === sessionId ? 'true' : undefined}>
                          <button
                            type="button"
                            className="t3g-history-open"
                            data-testid="guide-history-item"
                            onClick={() => pickSessionRef.current?.(s)}
                          >
                            <span className="t3g-history-title">{s.title}</span>
                            <span className="t3g-history-meta">
                              {formatHistoryTime(s.updatedAt)} · {s.messages.filter((m) => m.role === 'user').length} question
                              {s.messages.filter((m) => m.role === 'user').length === 1 ? '' : 's'}
                            </span>
                          </button>
                          {confirmDeleteId === s.id ? (
                            <span className="t3g-history-confirm" data-testid="guide-history-confirm">
                              <button
                                type="button"
                                className="t3g-history-yes"
                                data-testid="guide-history-delete-confirm"
                                aria-label={`Confirm delete chat: ${s.title}`}
                                onClick={() => deleteSession(s.id)}
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                className="t3g-history-no"
                                data-testid="guide-history-delete-cancel"
                                aria-label={`Keep chat: ${s.title}`}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Keep
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="t3g-history-del"
                              data-testid="guide-history-delete"
                              aria-label={`Delete chat: ${s.title}`}
                              title="Delete chat"
                              onClick={() => askDeleteSession(s.id)}
                            >
                              <Trash2 size={13} aria-hidden />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </div>
          ) : tourActive && tour ? (
            tourCard
          ) : (
            <>
              <div
                className="t3g-messages"
                role="log"
                aria-live="polite"
                aria-label="Guide conversation"
                ref={listRef}
                data-guide-messages="true"
              >
                {messages.length === 0 ? (
                  <div className="t3g-msg t3g-msg-assistant" data-guide-greeting="true">
                    {greeting}
                  </div>
                ) : null}
                {messages.map((m, i) => {
                  const isUser = m.role === 'user';
                  const editing = isUser && editingId === m.id;
                  const isCopied = copied?.id === m.id;
                  const copyState = isCopied ? (copied?.ok ? 'Copied' : 'Copy failed') : null;
                  const copyLabel = copyState ?? (isUser ? 'Copy prompt' : 'Copy reply');
                  const laterCount = messages.length - i - 1;
                  return (
                    <div
                      key={m.id}
                      className={`t3g-turn ${isUser ? 't3g-turn-user' : 't3g-turn-assistant'}`}
                      data-guide-turn={m.role}
                    >
                      {editing ? (
                        <div className="t3g-msg t3g-msg-user t3g-msg-editing" data-guide-message="user">
                          <textarea
                            ref={editRef}
                            className="t3g-edit-input"
                            data-testid="guide-edit-input"
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelEdit();
                              }
                              if (e.key === 'Enter' && !e.shiftKey) {
                                if (e.nativeEvent.isComposing) return;
                                e.preventDefault();
                                saveEdit(m.id);
                              }
                            }}
                            rows={Math.min(6, Math.max(2, Math.ceil(editText.length / 34)))}
                            maxLength={1000}
                            aria-label="Edit prompt"
                            disabled={busy}
                          />
                          <div className="t3g-edit-actions">
                            <button
                              type="button"
                              className="t3g-edit-btn t3g-edit-save"
                              data-testid="guide-edit-save"
                              disabled={busy || !editText.trim()}
                              onClick={() => saveEdit(m.id)}
                            >
                              Save &amp; resend
                            </button>
                            <button type="button" className="t3g-edit-btn" data-testid="guide-edit-cancel" onClick={cancelEdit}>
                              Cancel
                            </button>
                          </div>
                          {laterCount > 0 ? (
                            <p className="t3g-edit-note" data-testid="guide-edit-note">
                              Saving resends this prompt and removes the {laterCount} message{laterCount === 1 ? '' : 's'} after it.
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <>
                          <div
                            className={`t3g-msg ${isUser ? 't3g-msg-user' : 't3g-msg-assistant'}${m.error ? ' t3g-msg-error' : ''}`}
                            data-guide-message={m.role}
                          >
                            {m.content}
                          </div>
                          <div className="t3g-msg-tools" data-guide-tools={m.role}>
                            <button
                              type="button"
                              className="t3g-tool"
                              data-testid="guide-copy"
                              data-guide-action="copy"
                              data-copied={isCopied ? (copied?.ok ? 'true' : 'failed') : undefined}
                              aria-label={copyLabel}
                              title={copyLabel}
                              onClick={() => void copyMessage(m.id, m.content)}
                            >
                              {isCopied && copied?.ok ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
                              {copyState ? <span>{copyState}</span> : null}
                            </button>
                            {isUser ? (
                              <>
                                <button
                                  type="button"
                                  className="t3g-tool"
                                  data-testid="guide-edit"
                                  data-guide-action="edit"
                                  aria-label="Edit prompt"
                                  title="Edit prompt"
                                  disabled={busy}
                                  onClick={() => startEdit(m)}
                                >
                                  <Pencil size={12} aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  className="t3g-tool t3g-tool-danger"
                                  data-testid="guide-delete-prompt"
                                  data-guide-action="delete"
                                  aria-label="Delete prompt"
                                  title="Delete prompt"
                                  disabled={busy}
                                  onClick={() => removePrompt(m.id)}
                                >
                                  <Trash2 size={12} aria-hidden />
                                </button>
                              </>
                            ) : null}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
                {busy ? (
                  <div className="t3g-msg t3g-msg-assistant" aria-label="T3 Guide is thinking">
                    <span className="t3g-typing" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                ) : null}
                <div ref={endRef} />
              </div>

              {composer}
              <p className="t3g-foot">
                {role === 'admin'
                  ? 'Verified admin mode. Answers use admin knowledge — never share passwords, keys or tokens in chat.'
                  : 'Answers come from Club T3 GYM site info. For bookings or payment issues, call or WhatsApp 086034 26251.'}
              </p>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
