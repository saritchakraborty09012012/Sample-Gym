/**
 * D-063: shared "Public switch + schedule publish" rules for plans, offers and updates.
 * Public visibility = active (Public switch ON) and the schedule time (if any) has passed.
 * Plans and offers also need verified terms and a confirmed price/duration before they are public.
 * Pure module so the API, the UI and unit tests share the same logic.
 */

export type PublishState = 'public' | 'scheduled' | 'hidden';

export const PUBLISH_STATE_LABELS: Record<PublishState, string> = {
  public: 'Public now',
  scheduled: 'Scheduled',
  hidden: 'Hidden from public',
};

function futureTime(value: string | null | undefined, now: Date): boolean {
  if (!value) return false;
  const t = Date.parse(value);
  return !Number.isNaN(t) && t > now.getTime();
}

/** Active + schedule only (used by the generic switch and by updates, where starts_at is the schedule). */
export function publishState(active: boolean, publishAt: string | null | undefined, now: Date = new Date()): PublishState {
  if (!active) return 'hidden';
  if (futureTime(publishAt, now)) return 'scheduled';
  return 'public';
}

export type PublishFields = {
  active?: boolean | null;
  publish_at?: string | null;
  ready?: boolean;
};

/** Active + ready + not scheduled for later. `ready` covers terms / price / duration checks. */
export function rowPublishState(row: PublishFields, now: Date = new Date()): PublishState {
  if (!row.active) return 'hidden';
  if (row.ready === false) return 'hidden';
  if (futureTime(row.publish_at, now)) return 'scheduled';
  return 'public';
}

export type PlanPublishRow = {
  active?: boolean | null;
  terms_status?: string | null;
  price_inr?: number | null;
  duration_months?: number | null;
  valid_from?: string | null;
  valid_to?: string | null;
  publish_at?: string | null;
};

/** A plan row from the API/database. */
export function planPublishState(p: PlanPublishRow, now: Date = new Date()): PublishState {
  const today = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const ready =
    p.terms_status === 'VERIFIED' &&
    p.price_inr !== null &&
    p.price_inr !== undefined &&
    Number(p.price_inr) > 0 &&
    p.duration_months !== null &&
    p.duration_months !== undefined &&
    Number(p.duration_months) > 0 &&
    (!p.valid_from || p.valid_from <= today) &&
    (!p.valid_to || p.valid_to >= today);
  return rowPublishState({ active: p.active, publish_at: p.publish_at, ready }, now);
}

export type OfferPublishRow = {
  active?: boolean | null;
  terms_status?: string | null;
  price_inr?: number | null;
  duration_months?: number | null;
  valid_from?: string | null;
  valid_to?: string | null;
  publish_at?: string | null;
};

export function offerPublishState(o: OfferPublishRow, now: Date = new Date()): PublishState {
  const today = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const ready =
    o.terms_status === 'VERIFIED' &&
    o.price_inr !== null &&
    o.price_inr !== undefined &&
    Number(o.price_inr) > 0 &&
    o.duration_months !== null &&
    o.duration_months !== undefined &&
    Number(o.duration_months) > 0 &&
    (!o.valid_from || o.valid_from <= today) &&
    (!o.valid_to || o.valid_to >= today);
  return rowPublishState({ active: o.active, publish_at: o.publish_at, ready }, now);
}

export type UpdateScheduleRow = {
  active?: boolean | null;
  starts_at?: string | null;
  ends_at?: string | null;
};

/** Updates reuse starts_at as the scheduled publish time and ends_at as the auto-expiry. */
export function updatePublishState(u: UpdateScheduleRow, now: Date = new Date()): PublishState | 'expired' {
  if (!u.active) return 'hidden';
  if (futureTime(u.starts_at, now)) return 'scheduled';
  if (u.ends_at) {
    const end = Date.parse(u.ends_at);
    if (!Number.isNaN(end) && end < now.getTime()) return 'expired';
  }
  return 'public';
}

/** ISO string from a datetime-local input value, or '' when blank/invalid. */
export function localInputToIso(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** datetime-local input value from an ISO string, or '' when blank/invalid. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Validation shared by plan/offer API routes for an optional publish_at ISO value. */
export function publishAtProblem(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (Number.isNaN(Date.parse(value))) return 'Enter a valid publish date and time.';
  return null;
}
