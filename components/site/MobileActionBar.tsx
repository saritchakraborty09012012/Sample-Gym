'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Phone, MessageCircle, CreditCard, LogIn } from 'lucide-react';
import { SITE } from '@/lib/site';

export default function MobileActionBar() {
  const pathname = usePathname();
  if (pathname.startsWith('/admin')) return null;
  return (
    <nav
      aria-label="Quick actions"
      className="glass fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 gap-1 border-t border-white/10 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <a href={SITE.phoneTel} className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.65rem] font-bold uppercase tracking-wide text-paper sm:text-[0.7rem] sm:tracking-wider">
        <Phone size={18} className="text-volt" aria-hidden /> Call
      </a>
      <a
        href={SITE.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.65rem] font-bold uppercase tracking-wide text-paper sm:text-[0.7rem] sm:tracking-wider"
      >
        <MessageCircle size={18} className="text-volt" aria-hidden /> WhatsApp
      </a>
      <Link
        href="/account/login"
        className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.65rem] font-bold uppercase tracking-wide text-paper sm:text-[0.7rem] sm:tracking-wider"
        aria-label="Member login"
      >
        <LogIn size={18} className="text-volt" aria-hidden /> Login
      </Link>
      <Link href="/membership" className="flex flex-col items-center gap-0.5 rounded-xl bg-volt py-1.5 text-[0.65rem] font-extrabold uppercase tracking-wide text-ink sm:text-[0.7rem] sm:tracking-wider">
        <CreditCard size={18} aria-hidden /> Membership
      </Link>
    </nav>
  );
}
