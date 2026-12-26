'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import clsx from 'clsx';
import { getOpenStatus } from '@/lib/hours';

export default function StatusPill({ className }: { className?: string }) {
  const [status, setStatus] = useState<{ open: boolean; label: string; detail: string } | null>(null);

  useEffect(() => {
    const update = () => setStatus(getOpenStatus());
    update();
    const t = window.setInterval(update, 60_000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold tracking-wide',
        status?.open ? 'border-volt/40 bg-volt/10 text-volt' : 'border-white/15 bg-white/5 text-paper/80',
        className,
      )}
      title={status?.detail || 'Hours in IST'}
      aria-live="polite"
    >
      <span className={clsx('h-2 w-2 rounded-full', status?.open ? 'animate-pulse-glow bg-volt' : 'bg-muted')} aria-hidden />
      {status ? status.label : 'Checking hours…'}
      <Clock size={13} aria-hidden className="opacity-70" />
    </span>
  );
}
