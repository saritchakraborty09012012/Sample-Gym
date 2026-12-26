'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ExternalLink, Megaphone, X } from 'lucide-react';
import type { PublicSiteUpdate } from '@/lib/content';

const STORAGE_PREFIX = 't3-site-update-v1';

function storageKey(u: PublicSiteUpdate, surface: 'popup' | 'banner'): string {
  return `${STORAGE_PREFIX}:${u.id}:${u.updated_at}:${surface}`;
}

function loadDismissed(updates: PublicSiteUpdate[]): Record<string, true> {
  const out: Record<string, true> = {};
  try {
    for (const u of updates) {
      for (const surface of ['popup', 'banner'] as const) {
        const key = storageKey(u, surface);
        if (window.localStorage.getItem(key) === '1') out[key] = true;
      }
    }
  } catch {
    /* storage unavailable — show everything */
  }
  return out;
}

function UpdateLink({
  update,
  className,
  onNavigate,
}: {
  update: PublicSiteUpdate;
  className: string;
  onNavigate?: () => void;
}) {
  if (!update.link_url) return null;
  const label = update.link_label || 'Learn more';
  if (update.link_url.startsWith('/')) {
    return (
      <Link href={update.link_url} className={className} onClick={onNavigate}>
        {label}
      </Link>
    );
  }
  return (
    <a href={update.link_url} target="_blank" rel="noopener noreferrer" className={className} onClick={onNavigate}>
      {label} <ExternalLink size={13} aria-hidden />
    </a>
  );
}

/**
 * Public announcements posted from the admin dashboard (D-032).
 * Modes: popup, banner, both (popup first, then banner), page (listed on /updates only).
 * Dismissals are remembered per update version in localStorage. Data is fetched from
 * /api/updates on mount and when the tab regains focus so static pages stay fresh.
 */
export default function UpdatesOverlay() {
  const pathname = usePathname();
  const [updates, setUpdates] = useState<PublicSiteUpdate[]>([]);
  const [dismissed, setDismissed] = useState<Record<string, true>>({});
  const [readyPopupId, setReadyPopupId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastFocusRef = useRef<Element | null>(null);
  const hidden = pathname?.startsWith('/admin') ?? false;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch('/api/updates', { cache: 'no-store' });
        if (!res.ok) return;
        const out = (await res.json()) as { updates?: PublicSiteUpdate[] };
        if (!active) return;
        const list = Array.isArray(out.updates) ? out.updates : [];
        setUpdates(list);
        setDismissed(loadDismissed(list));
      } catch {
        /* offline or server hiccup — show nothing */
      }
    }
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const popups = updates.filter(
    (u) => (u.display_mode === 'popup' || u.display_mode === 'both') && !dismissed[storageKey(u, 'popup')],
  );
  const banners = updates.filter(
    (u) => (u.display_mode === 'banner' || u.display_mode === 'both') && !dismissed[storageKey(u, 'banner')],
  );
  const popup = hidden ? null : popups[0] || null;
  const banner = hidden ? null : banners.find((u) => !popup || u.id !== popup.id) || null;
  const popupVisible = Boolean(popup && readyPopupId === popup.id);

  // Reveal a popup shortly after the page appears (or after the previous one is dismissed).
  useEffect(() => {
    if (!popup) {
      setReadyPopupId(null);
      return;
    }
    if (readyPopupId === popup.id) return;
    const timer = window.setTimeout(() => setReadyPopupId(popup.id), 450);
    return () => window.clearTimeout(timer);
  }, [popup, readyPopupId]);

  const dismiss = useCallback((u: PublicSiteUpdate, surface: 'popup' | 'banner') => {
    const key = storageKey(u, surface);
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      /* ignore */
    }
    setDismissed((prev) => ({ ...prev, [key]: true }));
  }, []);

  // Escape closes a dismissible popup.
  useEffect(() => {
    if (!popupVisible || !popup || !popup.dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss(popup, 'popup');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popupVisible, popup, dismiss]);

  // Body scroll lock + focus handling while the popup is open.
  useEffect(() => {
    if (!popupVisible) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lastFocusRef.current = document.activeElement;
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      const prev = lastFocusRef.current;
      if (prev && prev instanceof HTMLElement && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  }, [popupVisible]);

  if (hidden) return null;

  const popupTitleId = popup ? `site-update-title-${popup.id}` : undefined;

  return (
    <>
      {popup && popupVisible ? (
        <div
          className="fixed inset-0 z-[85] flex items-end justify-center overflow-y-auto bg-black/70 p-4 pb-[calc(var(--action-bar-h)+1rem)] backdrop-blur-sm sm:items-center sm:pb-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && popup.dismissible) dismiss(popup, 'popup');
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={popupTitleId}
            tabIndex={-1}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-volt/30 bg-panel-2 shadow-2xl outline-none"
          >
            {popup.image_url ? (
              <img src={popup.image_url} alt="" className="max-h-60 w-full object-cover" />
            ) : (
              <div className="flex items-center gap-2 border-b border-line bg-ink/50 px-5 py-3 text-volt">
                <Megaphone size={16} aria-hidden />
                <span className="text-[0.65rem] font-bold uppercase tracking-[0.2em]">Club T3 update</span>
              </div>
            )}
            <div className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <p className="kicker !text-[0.62rem]">{popup.pinned ? 'Pinned announcement' : 'Announcement'}</p>
                {popup.dismissible ? (
                  <button
                    type="button"
                    onClick={() => dismiss(popup, 'popup')}
                    className="-mr-1 -mt-1 rounded-full border border-line p-1.5 text-muted transition-colors hover:border-volt/60 hover:text-paper"
                    aria-label="Close announcement"
                  >
                    <X size={16} aria-hidden />
                  </button>
                ) : null}
              </div>
              <h2 id={popupTitleId} className="font-display mt-2 text-3xl font-bold uppercase leading-[1.05] tracking-wide text-paper">
                {popup.title}
              </h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-paper/85">{popup.body}</p>
              {popup.link_url ? (
                <UpdateLink
                  update={popup}
                  className="btn btn-volt mt-5 w-full"
                  onNavigate={() => {
                    if (popup.dismissible) dismiss(popup, 'popup');
                  }}
                />
              ) : null}
              {!popup.dismissible ? (
                <p className="mt-4 text-center text-[0.68rem] text-muted">This announcement stays until the gym closes it.</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {banner ? (
        <div
          className="fixed inset-x-3 bottom-[calc(var(--action-bar-h)+0.75rem)] z-[70] lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[22rem]"
          role="region"
          aria-label="Site announcement"
        >
          <div className="flex items-stretch gap-3 rounded-2xl border border-volt/40 bg-panel-2/95 p-2.5 shadow-2xl backdrop-blur">
            {banner.image_url ? <img src={banner.image_url} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" /> : null}
            <div className="min-w-0 flex-1 py-0.5">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.18em] text-volt">{banner.pinned ? 'Pinned announcement' : 'Announcement'}</p>
              <p className="font-display truncate text-base font-bold uppercase leading-tight tracking-wide text-paper">{banner.title}</p>
              <p className="line-clamp-2 text-xs leading-snug text-paper/75">{banner.body}</p>
              {banner.link_url ? (
                <UpdateLink
                  update={banner}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-volt underline underline-offset-2 hover:text-volt-2"
                  onNavigate={() => {
                    if (banner.dismissible) dismiss(banner, 'banner');
                  }}
                />
              ) : null}
            </div>
            {banner.dismissible ? (
              <button
                type="button"
                onClick={() => dismiss(banner, 'banner')}
                className="h-fit shrink-0 rounded-full border border-line p-1.5 text-muted transition-colors hover:border-volt/60 hover:text-paper"
                aria-label="Dismiss announcement"
              >
                <X size={14} aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
