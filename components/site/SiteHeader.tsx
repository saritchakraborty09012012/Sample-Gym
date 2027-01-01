'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, CalendarCheck, Clock, LogIn, MapPin, Menu, MessageCircle, Phone, UserPlus, X } from 'lucide-react';
import clsx from 'clsx';
import Logo from './Logo';
import { NAV_LINKS, SITE } from '@/lib/site';

const MENU_LINKS = [...NAV_LINKS, { href: '/join', label: 'Membership Enquiry' }];

/** D-048: stable hooks so the T3 Guide tour can show users exactly which header tab to tap. */
const navSlug = (href: string) => (href === '/' ? 'home' : href.replace(/^\//, ''));

export default function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <header
      data-guide-id="site-header"
      className={clsx(
        'fixed inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top,0px)] transition-all duration-300',
        scrolled || open ? 'glass border-b border-white/10' : 'border-b border-transparent bg-gradient-to-b from-black/60 to-transparent',
      )}
    >
      <div className="mx-auto flex h-[var(--header-bar)] max-w-7xl items-center justify-between gap-3 px-4 md:px-6">
        <Logo />
        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              data-guide-id={`nav-${navSlug(l.href)}`}
              className={clsx(
                'rounded-full px-3 py-2 text-sm font-semibold transition-colors xl:px-3.5',
                isActive(l.href) ? 'bg-white/10 text-volt' : 'text-paper/80 hover:bg-white/5 hover:text-paper',
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <a href={SITE.phoneTel} className="btn btn-ghost hidden px-4 py-2 text-sm xl:inline-flex" aria-label={`Call Club T3 GYM at ${SITE.phoneDisplay}`}>
            <Phone size={16} aria-hidden /> <span className="hidden md:inline">{SITE.phoneDisplay}</span>
            <span className="md:hidden">Call</span>
          </a>
          <Link
            href="/account/login"
            className="btn btn-ghost hidden items-center gap-1.5 px-3.5 py-2 text-sm sm:inline-flex xl:px-4"
            aria-label="Member login"
          >
            <LogIn size={16} aria-hidden /> Member Login
          </Link>
          <Link href="/trial" className="btn btn-volt hidden px-4 py-2 text-sm sm:inline-flex">
            Free Trial
          </Link>
          <button
            type="button"
            data-guide-id="nav-toggle"
            className={clsx(
              'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors active:scale-95 lg:hidden',
              open ? 'border-volt bg-volt text-ink' : 'border-white/15 bg-white/[0.04] text-paper',
            )}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        </div>
      </div>

      {open && (
        <div
          id="mobile-menu"
          className="fixed inset-x-0 bottom-0 top-[var(--header-h)] z-40 overflow-y-auto overscroll-contain border-t border-white/10 bg-ink/95 backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto flex min-h-full max-w-2xl flex-col px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-1 sm:px-6">
            <nav aria-label="Mobile" className="grid">
              {MENU_LINKS.map((l, i) => {
                const active = isActive(l.href);
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    data-guide-id={`nav-m-${navSlug(l.href)}`}
                    onClick={() => setOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={clsx(
                      'group flex items-center justify-between gap-3 border-b border-white/[0.06] py-3.5 transition-colors active:text-volt',
                      active ? 'text-volt' : 'text-paper',
                    )}
                  >
                    <span className="flex items-baseline gap-3">
                      <span className={clsx('font-display text-xs font-bold tracking-[0.2em]', active ? 'text-volt' : 'text-paper/35')}>
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="display-italic text-[1.7rem] leading-none">{l.label}</span>
                    </span>
                    <ArrowUpRight size={18} className={clsx('shrink-0', active ? 'text-volt' : 'text-paper/40')} aria-hidden />
                  </Link>
                );
              })}
            </nav>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <Link href="/account/login" onClick={() => setOpen(false)} className="btn btn-volt py-3 text-sm">
                <LogIn size={16} aria-hidden /> Member Login
              </Link>
              <Link href="/account/signup" onClick={() => setOpen(false)} className="btn btn-ghost py-3 text-sm">
                <UserPlus size={16} aria-hidden /> Member Sign Up
              </Link>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <a href={SITE.phoneTel} className="btn btn-ghost py-3 text-sm">
                <Phone size={16} aria-hidden /> Call gym
              </a>
              <Link href="/trial" onClick={() => setOpen(false)} className="btn btn-ghost py-3 text-sm">
                <CalendarCheck size={16} aria-hidden /> Free Trial
              </Link>
            </div>
            <a
              href={SITE.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost mt-2.5 w-full py-3 text-sm"
            >
              <MessageCircle size={16} aria-hidden /> WhatsApp the gym
            </a>

            <div className="mt-6 space-y-2.5 border-t border-white/10 pt-5 text-sm leading-relaxed text-muted">
              <p className="flex items-start gap-2.5">
                <MapPin size={16} className="mt-0.5 shrink-0 text-volt" aria-hidden />
                <span>
                  {SITE.addressLine1}, {SITE.addressLine2}, {SITE.addressRegion}. {SITE.landmark}.
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <Clock size={16} className="shrink-0 text-volt" aria-hidden /> {SITE.hoursDisplay}
              </p>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
