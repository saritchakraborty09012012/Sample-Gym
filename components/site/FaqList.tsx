'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import clsx from 'clsx';

export default function FaqList({ items }: { items: readonly { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-panel/60">
      {items.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.q}>
            <h3>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left text-[0.95rem] font-semibold text-paper transition-colors hover:text-volt sm:px-5 sm:text-base md:px-6"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${i}`}
                id={`faq-btn-${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
              >
                <span>{item.q}</span>
                <ChevronDown size={18} aria-hidden className={clsx('shrink-0 transition-transform', isOpen && 'rotate-180 text-volt')} />
              </button>
            </h3>
            <div
              id={`faq-panel-${i}`}
              role="region"
              aria-labelledby={`faq-btn-${i}`}
              hidden={!isOpen}
              className="px-4 pb-4 text-[0.84rem] leading-relaxed text-muted sm:px-5 sm:pb-5 md:px-6 md:text-base"
            >
              {item.a}
            </div>
          </div>
        );
      })}
    </div>
  );
}
