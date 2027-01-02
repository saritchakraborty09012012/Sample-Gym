'use client';

import { CalendarClock, Eye, EyeOff } from 'lucide-react';
import { PUBLISH_STATE_LABELS, type PublishState } from '@/lib/publish';

export function publishPillClass(state: PublishState): string {
  if (state === 'public') return 'border-volt/50 bg-volt/10 text-volt';
  if (state === 'scheduled') return 'border-orange/50 bg-orange/10 text-orange';
  return 'border-line text-muted';
}

function fmtSchedule(localValue: string): string {
  if (!localValue) return '';
  const d = new Date(localValue);
  if (Number.isNaN(d.getTime())) return localValue;
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * D-063: "Public" switch + optional scheduled release date/time for plans, offers and updates.
 * ON = visible on the public site as soon as the schedule allows; OFF = hidden from the public site
 * but still listed here for admins.
 */
export default function PublishControl({
  active,
  onActiveChange,
  publishAt,
  onPublishAtChange,
  state,
  blockedReason,
  scheduleLabel = 'Schedule public release (optional)',
  scheduleHint = 'Leave blank to make it public immediately when the Public switch is on. Times use this computer’s time zone.',
  idPrefix,
}: {
  active: boolean;
  onActiveChange: (next: boolean) => void;
  publishAt: string;
  onPublishAtChange: (next: string) => void;
  state: PublishState;
  blockedReason?: string | null;
  scheduleLabel?: string;
  scheduleHint?: string;
  idPrefix: string;
}) {
  const when = fmtSchedule(publishAt);
  const note =
    state === 'hidden'
      ? blockedReason || 'Hidden from the public site. Only admins can see it here.'
      : state === 'scheduled'
        ? `Scheduled — it becomes public on ${when || 'the chosen date'}. Until then only admins can see it.`
        : 'Public now — visitors can see it on the public site.';

  return (
    <div className="rounded-xl border border-line bg-ink/40 p-3" data-publish-control={idPrefix}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label="Public"
            onClick={() => onActiveChange(!active)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
              active ? 'border-volt bg-volt' : 'border-line bg-panel-2'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                active ? 'translate-x-[1.4rem] bg-ink' : 'translate-x-[0.2rem] bg-muted'
              }`}
            />
          </button>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-paper">
            {active ? <Eye size={14} className="text-volt" aria-hidden /> : <EyeOff size={14} className="text-muted" aria-hidden />}
            Public
          </span>
          <span className="text-xs text-muted">{active ? 'ON' : 'OFF'}</span>
        </div>
        <span
          data-publish-state={state}
          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide ${publishPillClass(state)}`}
        >
          {PUBLISH_STATE_LABELS[state]}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
        <div>
          <label className="label" htmlFor={`${idPrefix}-publish-at`}>
            {scheduleLabel}
          </label>
          <input
            id={`${idPrefix}-publish-at`}
            type="datetime-local"
            value={publishAt}
            onChange={(e) => onPublishAtChange(e.target.value)}
            className="field !py-2 !text-sm"
          />
        </div>
        <p className="flex items-start gap-1.5 text-[0.7rem] leading-relaxed text-muted sm:pb-1.5">
          <CalendarClock size={13} className="mt-0.5 shrink-0" aria-hidden /> {scheduleHint}
        </p>
      </div>
      {publishAt ? (
        <button
          type="button"
          onClick={() => onPublishAtChange('')}
          className="mt-1.5 text-[0.7rem] font-semibold text-volt underline underline-offset-2 hover:text-paper"
        >
          Clear scheduled date (publish immediately when Public is ON)
        </button>
      ) : null}
      <p className="mt-2 text-[0.72rem] leading-relaxed text-paper/80" data-publish-note>
        {note}
      </p>
    </div>
  );
}
