'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowUp, X } from 'lucide-react';
import { AUTH_CHANGED_EVENT, readStoredAdminSession } from '@/lib/admin-session';
import type { GuideAction, GuideChatResponse, GuideContextResponse, GuideEmotion, GuideRole } from '@/lib/guide/types';
import Mascot from './Mascot';

const EMOTIONS: readonly GuideEmotion[] = ['idle', 'wave', 'point', 'celebrate', 'thinking'];
const MEMBER_TOKEN_KEY = 't3_member_token';
const DEFAULT_GREETING = "Hi! I'm T3 Guide. Ask me about plans, timings, trials, payments or finding your way around the gym website.";
const MAX_ACTIONS = 3;

type ChatMsg = { id: number; role: 'user' | 'assistant'; content: string; error?: boolean };
type HighlightBox = { x: number; y: number; w: number; h: number; label: string };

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
  if (targetId === 'admin-export') return 'overview';
  if (
    targetId === 'admin-mechanic' ||
    targetId === 'admin-mechanic-panel' ||
    targetId === 'admin-mechanic-run' ||
    targetId === 'admin-mechanic-latest' ||
    targetId === 'admin-mechanic-history' ||
    targetId === 'admin-mechanic-alert' ||
    targetId.startsWith('admin-mechanic-')
  ) {
    return 'mechanic';
  }
  if (targetId === 'admin-panel') return 'overview';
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
 * T3 Guide - global floating help mascot and chat panel (D-046).
 * Mounted once in the root layout so the character stays alive across client-side navigations.
 * Chat requests send the browser bearer token (if any); the server resolves the role and never trusts client role fields.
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
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [emotion, setEmotionState] = useState<GuideEmotion>('idle');
  const [pointing, setPointing] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [glide, setGlide] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [panelBottom, setPanelBottom] = useState(104);
  const [highlight, setHighlight] = useState<HighlightBox | null>(null);

  const pathnameRef = useRef(pathname);
  const roleRef = useRef<GuideRole>('guest');
  const emotionRef = useRef<GuideEmotion>('idle');
  const busyRef = useRef(false);
  const pointingRef = useRef(false);
  const messagesRef = useRef<ChatMsg[]>([]);
  const nextIdRef = useRef(1);
  const runSeqRef = useRef(0);
  const runActiveRef = useRef(false);
  const emotionTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const sendMessageRef = useRef<((raw: string) => Promise<void>) | null>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);
  useEffect(() => {
    pointingRef.current = pointing;
  }, [pointing]);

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

  const setRoleSafe = useCallback((next: GuideRole) => {
    roleRef.current = next;
    setRole(next);
  }, []);

  const idleMetrics = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const small = w < 640;
    const desktop = w >= 1024;
    const adminPath = pathnameRef.current.startsWith('/admin');
    const size = small ? 64 : 72;
    // Public mobile pages have a fixed bottom action bar; /admin does not.
    const bar = !adminPath && !desktop ? 68 : 0;
    const x = w - size - (small ? 14 : 20);
    const y = h - size - bar - (small ? 14 : 20);
    return { x, y, size, bar, small };
  }, []);

  const goIdle = useCallback(() => {
    const m = idleMetrics();
    setPos({ x: Math.max(8, m.x), y: Math.max(8, m.y) });
    setPanelBottom(m.bar + m.size + (m.small ? 22 : 30));
    setPlaced(true);
  }, [idleMetrics]);

  const cancelPendingActions = useCallback(() => {
    runSeqRef.current += 1;
    runActiveRef.current = false;
    setHighlight(null);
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
      if (Array.isArray(out.suggestions) && out.suggestions.length) setSuggestions(out.suggestions.filter((s) => typeof s === 'string').slice(0, 6));
    } catch {
      /* keep the public defaults; the chat API still enforces role on the server */
    }
  }, [setRoleSafe]);

  // Initial placement + context sync, and re-sync whenever the client route changes (token may have changed too).
  useEffect(() => {
    goIdle();
    void refreshContext();
  }, [pathname, goIdle, refreshContext]);

  // Enable the glide transition only after the mascot has snapped to its corner, so it never flies in
  // from the top-left on first paint.
  useEffect(() => {
    const t = window.setTimeout(() => setGlide(true), 160);
    return () => window.clearTimeout(t);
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
    goIdle();
  }, [pathname, goIdle, setEmotion]);

  useEffect(() => {
    return () => {
      if (emotionTimerRef.current !== null) window.clearTimeout(emotionTimerRef.current);
      runSeqRef.current += 1;
    };
  }, []);

  // Keep the conversation scrolled to the newest message.
  useEffect(() => {
    if (!open) return;
    const box = listRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [open, messages, busy, greeting]);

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

  const closePanel = useCallback(() => setOpen(false), []);

  // Allow other UI (for example a page CTA) to open the guide with an optional question.
  useEffect(() => {
    const onOpenEvent = (event: Event) => {
      const prompt = (event as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (open && typeof prompt === 'string' && prompt.trim()) {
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
  }, [open, openPanel, refreshContext]);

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
            const adminPath = path === '/admin' || path.startsWith('/admin/');
            if (path.startsWith('/') && path !== pathnameRef.current && (!adminPath || roleRef.current === 'admin')) {
              router.push(path);
            }
            await sleep(450);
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
            el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
            const rect = await settleRect(el, reduce ? 140 : 800);
            if (!stillActive()) continue;

            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const pad = 6;
            const x = Math.max(4, rect.left - pad);
            const y = Math.max(4, rect.top - pad);
            const w = Math.min(vw - x - 4, rect.width + pad * 2);
            const h = Math.min(vh - y - 4, rect.height + pad * 2);
            if (w < 8 || h < 8) continue;

            const m = idleMetrics();
            const bubble = m.size;
            let bx = x + w + 14;
            if (bx + bubble > vw - 6) bx = x - bubble - 14;
            if (bx < 6) bx = vw - bubble - 14;
            bx = clamp(bx, 8, Math.max(8, vw - bubble - 8));
            let by = y + h * 0.32 - bubble / 2;
            by = clamp(by, 8, Math.max(8, vh - bubble - 8));

            setHighlight({ x, y, w, h, label: 'T3 Guide is pointing here' });
            setEmotion('point');
            setPointing(true);
            setPos({ x: bx, y: by });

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
    [goIdle, idleMetrics, router, setEmotion],
  );

  const sendMessage = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, 1000);
      if (!text || busyRef.current) return;

      const history = messagesRef.current
        .filter((m) => !m.error)
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 400) }));

      clearEmotionTimer();
      cancelPendingActions();
      const userMsg: ChatMsg = { id: nextIdRef.current++, role: 'user', content: text };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      busyRef.current = true;
      setBusy(true);
      setEmotion('thinking');

      try {
        const token = getAuthToken();
        const res = await fetch('/api/guide/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ message: text, path: pathnameRef.current, history }),
        });
        const out = (await res.json().catch(() => ({}))) as Partial<GuideChatResponse> & { error?: string };
        if (!res.ok || !out.ok || typeof out.reply !== 'string') {
          const msg = out.error || 'T3 Guide could not answer right now. Please try again or call the gym on 086034 26251.';
          setMessages((prev) => [...prev, { id: nextIdRef.current++, role: 'assistant', content: msg, error: true }]);
          setEmotion('idle');
          return;
        }
        setMessages((prev) => [...prev, { id: nextIdRef.current++, role: 'assistant', content: out.reply as string }]);

        if (out.role === 'admin' || out.role === 'member' || out.role === 'guest') {
          if (out.role !== roleRef.current) {
            setRoleSafe(out.role);
            void refreshContext();
          }
        }
        if (Array.isArray(out.suggestions) && out.suggestions.length) {
          const clean = out.suggestions.filter((s) => typeof s === 'string').slice(0, 6);
          if (clean.length) setSuggestions(clean);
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

        const actions = Array.isArray(out.actions) ? (out.actions as GuideAction[]) : [];
        if (actions.length) {
          const seq = runSeqRef.current + 1;
          runSeqRef.current = seq;
          void performActions(actions, seq);
        } else {
          goIdle();
        }
      } catch {
        setMessages((prev) => [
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
    [cancelPendingActions, clearEmotionTimer, goIdle, performActions, refreshContext, setEmotion, setRoleSafe],
  );

  // Stable ref so the custom-event listener can call the latest sendMessage without re-subscribing.
  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const togglePanel = useCallback(() => {
    if (open) closePanel();
    else openPanel();
  }, [open, closePanel, openPanel]);

  const rootStyle = { '--t3g-panel-bottom': `${panelBottom}px` } as CSSProperties;

  return (
    <div className="t3g-root" data-role={role} data-open={open ? 'true' : 'false'} style={rootStyle}>
      {highlight ? (
        <div
          className="t3g-highlight"
          data-visible="true"
          data-big={highlight.w >= 280 ? 'true' : 'false'}
          style={{
            transform: `translate3d(${highlight.x}px, ${highlight.y}px, 0)`,
            width: `${highlight.w}px`,
            height: `${highlight.h}px`,
          }}
          aria-hidden="true"
        >
          <span className="t3g-highlight-label">{highlight.label}</span>
        </div>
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
        aria-label={open ? 'Close T3 Guide help' : 'Open T3 Guide help'}
        aria-expanded={open}
        aria-controls="t3-guide-panel"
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

      {open ? (
        <section id="t3-guide-panel" className="t3g-panel" role="dialog" aria-label="T3 Guide help" data-testid="guide-panel">
          <header className="t3g-panel-head">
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
          </header>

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
            {messages.map((m) => (
              <div
                key={m.id}
                className={`t3g-msg ${m.role === 'user' ? 't3g-msg-user' : 't3g-msg-assistant'}${m.error ? ' t3g-msg-error' : ''}`}
                data-guide-message={m.role}
              >
                {m.content}
              </div>
            ))}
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

          {suggestions.length && !busy ? (
            <div className="t3g-chips" aria-label="Suggested questions">
              {suggestions.slice(0, 4).map((s) => (
                <button key={s} type="button" className="t3g-chip" disabled={busy} onClick={() => void sendMessage(s)}>
                  {s}
                </button>
              ))}
            </div>
          ) : null}

          <form
            className="t3g-form"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
          >
            <input
              ref={inputRef}
              className="t3g-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={role === 'admin' ? 'Ask about the admin panel or Mechanic…' : 'Ask about plans, timings, trials…'}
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
          <p className="t3g-foot">
            {role === 'admin'
              ? 'Verified admin mode. Answers use admin knowledge — never share passwords, keys or tokens in chat.'
              : 'Answers come from Club T3 GYM site info. For bookings or payment issues, call or WhatsApp 086034 26251.'}
          </p>
        </section>
      ) : null}
    </div>
  );
}
