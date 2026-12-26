'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Phone, MessageCircle, CreditCard } from 'lucide-react';
import { SITE } from '@/lib/site';

export default function MobileActionBar() {
  const pathname = usePathname();
  if (pathname.startsWith('/admin')) return null;
  return (
    <nav
      aria-label="Quick actions"
      className="glass fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 gap-1 border-t border-white/10 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <a href={SITE.phoneTel} className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.7rem] font-bold uppercase tracking-wider text-paper">
        <Phone size={18} className="text-volt" aria-hidden /> Call
      </a>
      <a
        href={SITE.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.7rem] font-bold uppercase tracking-wider text-paper"
      >
        <MessageCircle size={18} className="text-volt" aria-hidden /> WhatsApp
      </a>
      <Link href="/membership" className="flex flex-col items-center gap-0.5 rounded-xl bg-volt py-1.5 text-[0.7rem] font-extrabold uppercase tracking-wider text-ink">
        <CreditCard size={18} aria-hidden /> Membership
      </Link>
    </nav>
  );
}
