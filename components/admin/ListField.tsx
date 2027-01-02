'use client';

import { GripVertical, Plus, X } from 'lucide-react';

/**
 * D-063: add / remove list editor for short text rows (plan features, offer inclusions).
 * Persists as a plain string array; blank rows are dropped on save.
 */
export default function ListField({
  id,
  label,
  items,
  onChange,
  placeholder,
  addLabel = 'Add item',
  emptyText = 'No items yet.',
  max = 12,
  maxLength = 160,
  hint,
}: {
  id: string;
  label: string;
  items: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  addLabel?: string;
  emptyText?: string;
  max?: number;
  maxLength?: number;
  hint?: string;
}) {
  function update(index: number, value: string) {
    onChange(items.map((it, i) => (i === index ? value : it)));
  }
  function remove(index: number) {
    onChange(items.filter((_, i) => i !== index));
  }
  function add() {
    if (items.length >= max) return;
    onChange([...items, '']);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label className="label !mb-0" htmlFor={`${id}-0`}>
          {label}
        </label>
        <span className="text-[0.68rem] text-muted">
          {items.filter((s) => s.trim()).length}/{max}
        </span>
      </div>
      <div className="mt-1.5 space-y-2">
        {items.length ? (
          items.map((item, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} className="flex items-center gap-2">
              <GripVertical size={14} className="shrink-0 text-muted/60" aria-hidden />
              <input
                id={`${id}-${i}`}
                value={item}
                onChange={(e) => update(i, e.target.value)}
                maxLength={maxLength}
                className="field !py-2 !text-sm"
                placeholder={placeholder}
              />
              <button
                type="button"
                onClick={() => remove(i)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-orange/60 hover:text-orange"
                aria-label={`Remove ${label.toLowerCase()} row ${i + 1}`}
                title="Remove this row"
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          ))
        ) : (
          <p className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">{emptyText}</p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={add}
          disabled={items.length >= max}
          className="btn btn-ghost px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={13} aria-hidden /> {addLabel}
        </button>
        {hint ? <span className="text-[0.7rem] text-muted">{hint}</span> : null}
      </div>
    </div>
  );
}
