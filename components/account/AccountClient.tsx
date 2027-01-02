'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Camera,
  CheckCircle2,
  CreditCard,
  Dumbbell,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { notifyAuthChanged } from '@/lib/admin-session';
import { getBrowserSupabase, revokeBrowserSession } from '@/lib/supabase-browser';
import { SITE, formatINR } from '@/lib/site';
import { daysUntil, paymentChannel, paymentModeLabel } from '@/lib/account-rules';

type Membership = {
  id: string;
  plan_id: string | null;
  status: string;
  start_date: string | null;
  expiry_date: string | null;
  auto_renew: boolean;
  price_paid_inr: number | null;
  has_subscription: boolean;
  subscription_status: string | null;
  cancelled_at: string | null;
  plan_name: string | null;
  plan_slug: string | null;
  duration_months: number | null;
  plan_features: unknown;
  plan_price_inr: number | null;
  requested_plan_name: string | null;
  requested_plan_slug: string | null;
  requested_at: string | null;
  created_at: string;
};
type Payment = {
  id: string;
  amount_inr: number;
  status: string;
  gateway: string;
  method: string | null;
  payment_mode: string | null;
  paid_at: string | null;
  created_at: string;
  verified_at: string | null;
  razorpay_payment_id: string | null;
  recorded_by_email: string | null;
  reference_note: string | null;
  plan_name: string | null;
  membership_id: string | null;
};
type PlanOption = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  duration_months: number | null;
  price_inr: number | null;
  features: unknown;
  pt_included: boolean;
  sort_order: number;
};
type TrainerInfo = {
  id: string;
  name: string;
  role_title: string | null;
  specializations: string[];
  bio: string | null;
  photo_url: string | null;
  email: string | null;
  verified: boolean;
  active: boolean;
};
type MeData = {
  profile: {
    id: string;
    email: string | null;
    full_name: string | null;
    phone: string | null;
    role: string;
    date_of_birth: string | null;
    photo_url?: string | null;
  };
  photo_url?: string | null;
  account_kind?: string;
  is_trainer?: boolean;
  trainer?: TrainerInfo | null;
  memberships: Membership[];
  payments: Payment[];
  plans: PlanOption[];
  payments_mode: string;
};

const TOKEN_KEY = 't3_member_token';

const STATUS_STYLES: Record<string, string> = {
  active: 'border-volt/40 bg-volt/10 text-volt',
  expiring: 'border-orange/40 bg-orange/10 text-orange',
  pending_payment: 'border-white/20 bg-white/5 text-paper/80',
  pending_activation: 'border-white/20 bg-white/5 text-paper/80',
  expired: 'border-white/15 bg-white/5 text-muted',
  cancelled: 'border-white/15 bg-white/5 text-muted',
  refunded: 'border-white/15 bg-white/5 text-muted',
};

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export default function AccountClient() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState<MeData | null>(null);
  const [loadingMe, setLoadingMe] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionBusy, setActionBusy] = useState('');
  // D-061: optional profile photo — members, admins and trainers can upload / remove their own.
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoMsg, setPhotoMsg] = useState('');
  const photoFileRef = useRef<HTMLInputElement>(null);

  const clearToken = useCallback(() => {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage blocked */
    }
    setToken(null);
    setMe(null);
    setPhotoUrl(null);
    notifyAuthChanged();
  }, []);

  const loadMe = useCallback(
    async (t: string) => {
      setLoadingMe(true);
      setError('');
      try {
        const res = await fetch('/api/account/me', { method: 'POST', headers: { Authorization: `Bearer ${t}` } });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & MeData;
        if (!res.ok || !data.ok) {
          if (res.status === 401) {
            clearToken();
            setError('Your session expired. Please log in again.');
            return;
          }
          if (res.status === 403) {
            clearToken();
            setError(data.error || 'This account is not available. Contact the gym desk.');
            return;
          }
          setError(data.error || 'Could not load your account.');
          return;
        }
        setMe(data);
        setPhotoUrl(data.photo_url || data.trainer?.photo_url || data.profile.photo_url || null);
        setEditName(data.profile.full_name || '');
        setEditPhone(data.profile.phone || '');
      } catch {
        setError('Network error while loading your account.');
      } finally {
        setLoadingMe(false);
        setBooting(false);
      }
    },
    [clearToken],
  );

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.sessionStorage.getItem(TOKEN_KEY);
    } catch {
      /* storage blocked */
    }
    if (saved) {
      setToken(saved);
      void loadMe(saved);
    } else {
      setBooting(false);
    }
  }, [loadMe]);

  function signOut() {
    try {
      const saved = window.sessionStorage.getItem(TOKEN_KEY);
      const supabase = getBrowserSupabase();
      if (supabase && saved) void revokeBrowserSession(saved, '');
      else void supabase?.auth.signOut({ scope: 'local' });
    } catch {
      /* noop */
    }
    clearToken();
    setInfo('');
    setError('');
    setActionMsg('');
  }

  async function accountAction(action: 'profile' | 'request-plan' | 'cancel-subscription', body: Record<string, unknown>) {
    if (!token) return;
    setActionMsg('');
    setError('');
    setActionBusy(action + (typeof body.plan_id === 'string' ? `:${body.plan_id}` : ''));
    try {
      const res = await fetch(`/api/account/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; redirect?: string; message?: string };
      if (res.status === 401) {
        clearToken();
        setError('Your session expired. Please log in again.');
        return;
      }
      if (!res.ok || !data.ok) {
        setActionMsg(data.error || 'Could not complete that action.');
        return;
      }
      if (data.redirect) {
        router.push(data.redirect);
        return;
      }
      setActionMsg(action === 'profile' ? 'Profile saved.' : data.message || 'Request recorded.');
      await loadMe(token);
    } catch {
      setActionMsg('Network error. Please try again.');
    } finally {
      setActionBusy('');
    }
  }

  async function uploadOwnPhoto(file: File | undefined) {
    if (!file || !token || photoBusy) return;
    setPhotoError('');
    setPhotoMsg('');
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Image is too large. Maximum size is 5 MB.');
      if (photoFileRef.current) photoFileRef.current.value = '';
      return;
    }
    setPhotoBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/account/photo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
      if (res.status === 401) {
        clearToken();
        setError('Your session expired. Please log in again.');
        return;
      }
      if (!res.ok || !out.ok) {
        setPhotoError(out.error || 'Could not upload your photo. Please try again.');
        return;
      }
      setPhotoUrl(out.url || null);
      setPhotoMsg('Profile photo updated.');
      await loadMe(token);
    } catch {
      setPhotoError('Network error while uploading your photo.');
    } finally {
      if (photoFileRef.current) photoFileRef.current.value = '';
      setPhotoBusy(false);
    }
  }

  async function removeOwnPhoto() {
    if (!token || photoBusy) return;
    setPhotoError('');
    setPhotoMsg('');
    setPhotoBusy(true);
    try {
      const res = await fetch('/api/account/photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.status === 401) {
        clearToken();
        setError('Your session expired. Please log in again.');
        return;
      }
      if (!res.ok || !out.ok) {
        setPhotoError(out.error || 'Could not remove your photo. Please try again.');
        return;
      }
      setPhotoUrl(null);
      setPhotoMsg('Profile photo removed.');
      await loadMe(token);
    } catch {
      setPhotoError('Network error while removing your photo.');
    } finally {
      setPhotoBusy(false);
    }
  }

  const current = useMemo(() => {
    if (!me) return null;
    return me.memberships.find((m) => m.status === 'active' || m.status === 'expiring') || null;
  }, [me]);

  const upcoming = useMemo(() => {
    if (!current || !current.expiry_date) return null;
    return {
      date: current.expiry_date,
      days: daysUntil(current.expiry_date),
      amount: current.plan_price_inr ?? current.price_paid_inr ?? null,
      autoRenew: current.auto_renew && current.has_subscription,
    };
  }, [current]);

  const facilities = useMemo(() => {
    if (!current) return [];
    const fromMembership = asStringList(current.plan_features);
    if (fromMembership.length) return fromMembership;
    const plan = me?.plans.find((p) => p.id === current.plan_id);
    return asStringList(plan?.features);
  }, [current, me]);

  /* ── signed out ─────────────────────────────────────────────────── */
  if (!token) {
    return (
      <div className="card mx-auto max-w-md p-6 md:p-8">
        <UserRound size={28} className="text-volt" aria-hidden />
        <p className="kicker mt-3">Member account</p>
        <h2 className="display-italic mt-2 text-3xl text-paper">Log in to your account.</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          See your current plan, upcoming payment, facilities and every bill — with payment mode and date-time.
        </p>
        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
            {error}
          </p>
        ) : null}
        {booting ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <Loader2 size={16} className="animate-spin text-volt" aria-hidden /> Checking your session…
          </p>
        ) : (
          <div className="mt-5 grid gap-2.5">
            <Link href="/account/login" className="btn btn-volt w-full py-2.5 text-sm">
              Member login <ArrowRight size={15} aria-hidden />
            </Link>
            <Link href="/account/signup" className="btn btn-ghost w-full py-2.5 text-sm">
              Create member account
            </Link>
          </div>
        )}
        <p className="mt-3 text-center text-xs text-muted">
          Gym trainer?{' '}
          <Link href="/trainer" className="font-semibold text-volt underline underline-offset-2">
            Trainer login
          </Link>{' '}
          or{' '}
          <Link href="/trainer/signup" className="font-semibold text-volt underline underline-offset-2">
            create trainer login
          </Link>
          .
        </p>
        <p className="mt-5 text-xs leading-relaxed text-muted">
          Member accounts are created from the email the gym adds for you. Need help? Call the gym on{' '}
          <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
            {SITE.phoneDisplay}
          </a>
          .
        </p>
      </div>
    );
  }

  /* ── signed in ──────────────────────────────────────────────────── */
  const isTrainerOnly = Boolean(me && me.account_kind === 'trainer');

  const photoControl = (
    <div className="rounded-xl border border-line bg-ink/40 p-4" data-testid="account-photo">
      <p className="kicker flex items-center gap-1.5">
        <Camera size={14} aria-hidden /> Profile photo
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt="Your profile photo"
            data-testid="account-photo-preview"
            className="h-20 w-20 shrink-0 rounded-full border border-volt/40 object-cover"
          />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-dashed border-line text-muted">
            <UserRound size={30} aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={photoFileRef}
              id="pf-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              onChange={(e) => void uploadOwnPhoto(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => photoFileRef.current?.click()}
              disabled={photoBusy}
              className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
              data-testid="account-photo-upload"
            >
              {photoBusy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Upload size={14} aria-hidden />}
              {photoBusy ? 'Uploading…' : photoUrl ? 'Change photo' : 'Upload photo'}
            </button>
            {photoUrl ? (
              <button
                type="button"
                onClick={() => void removeOwnPhoto()}
                disabled={photoBusy}
                className="btn btn-ghost px-4 py-2 text-sm disabled:opacity-60"
                data-testid="account-photo-remove"
              >
                <Trash2 size={14} aria-hidden /> Remove photo
              </button>
            ) : null}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Optional. JPG, PNG, WebP or GIF up to 5 MB. Your photo appears next to your name in this account, and on the admin dashboard header when you
            have admin access.
          </p>
          {photoMsg ? (
            <p role="status" className="text-xs font-semibold text-volt">
              {photoMsg}
            </p>
          ) : null}
          {photoError ? (
            <p role="alert" className="text-xs text-orange">
              {photoError}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt="Your profile photo"
              className="h-10 w-10 shrink-0 rounded-full border border-volt/40 object-cover"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-ink/50 text-muted">
              <UserRound size={18} aria-hidden />
            </span>
          )}
          <p className="min-w-0 break-words text-sm text-muted">
            Signed in as <span className="font-semibold text-paper">{me?.profile.email || ''}</span>
            {isTrainerOnly ? (
              <span className="ml-2 inline-block rounded-full border border-sky-400/50 bg-sky-400/10 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-sky-300">
                Trainer
              </span>
            ) : null}
            {me?.profile.role === 'admin' ? (
              <Link href="/admin" className="ml-2 text-volt underline underline-offset-2">
                Open admin
              </Link>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => token && loadMe(token)} disabled={loadingMe} className="btn btn-ghost px-4 py-2 text-sm">
            {loadingMe ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RefreshCw size={15} aria-hidden />} Refresh
          </button>
          <button type="button" onClick={signOut} className="btn btn-ghost px-4 py-2 text-sm">
            <LogOut size={15} aria-hidden /> Sign out
          </button>
        </div>
      </div>

      {actionMsg ? (
        <p role="status" className="rounded-xl border border-volt/30 bg-volt/5 px-4 py-3 text-sm text-paper">
          {actionMsg}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          {error}
        </p>
      ) : null}

      {loadingMe && !me ? (
        <div className="card flex items-center gap-3 p-6 text-sm text-muted">
          <Loader2 size={17} className="animate-spin text-volt" aria-hidden /> Loading your membership…
        </div>
      ) : null}

      {me ? (
        <>
          {!isTrainerOnly ? (
            <>
          {/* Summary */}
          <div className="grid gap-4 md:grid-cols-3">
            <section className="card p-5" data-testid="current-plan" data-guide-id="account-current-plan">
              <p className="kicker flex items-center gap-1.5">
                <Dumbbell size={14} aria-hidden /> Current plan
              </p>
              {current ? (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <h2 className="display-italic text-2xl text-paper">{current.plan_name || 'Membership'}</h2>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[0.66rem] font-bold uppercase tracking-wider ${
                        STATUS_STYLES[current.status] || 'border-white/15 bg-white/5 text-muted'
                      }`}
                    >
                      {current.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <dl className="mt-3 space-y-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">Started</dt>
                      <dd className="text-paper">{formatDate(current.start_date)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">Valid until</dt>
                      <dd className="text-paper">{formatDate(current.expiry_date)}</dd>
                    </div>
                    {current.price_paid_inr !== null ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Paid</dt>
                        <dd className="font-semibold text-volt">{formatINR(current.price_paid_inr)}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {current.requested_plan_name ? (
                    <p className="mt-3 rounded-lg border border-orange/40 bg-orange/10 px-3 py-2 text-xs leading-relaxed text-paper">
                      Plan change requested: <span className="font-semibold">{current.requested_plan_name}</span> — pay at the gym desk to
                      activate it.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  No active plan yet. Choose a plan below — the gym desk records your payment and activates it.
                </p>
              )}
            </section>

            <section className="card p-5" data-testid="upcoming-payment" data-guide-id="account-upcoming-payment">
              <p className="kicker flex items-center gap-1.5">
                <CalendarClock size={14} aria-hidden /> Nearest upcoming payment
              </p>
              {current && upcoming ? (
                <>
                  <p className="mt-2 font-display text-2xl font-bold text-paper">{formatDate(upcoming.date)}</p>
                  <p className="mt-1 text-xs text-muted">
                    {upcoming.days === null
                      ? ''
                      : upcoming.days > 0
                        ? `${upcoming.days} day${upcoming.days === 1 ? '' : 's'} left on your current plan`
                        : upcoming.days === 0
                          ? 'Renewal date is today'
                          : `Renewal date passed ${Math.abs(upcoming.days)} day${Math.abs(upcoming.days) === 1 ? '' : 's'} ago`}
                  </p>
                  {upcoming.amount !== null ? (
                    <p className="mt-3 text-sm text-paper">
                      Renewal amount: <span className="font-semibold text-volt">{formatINR(upcoming.amount)}</span>
                    </p>
                  ) : null}
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    {upcoming.autoRenew
                      ? 'Auto-pay is on for this membership - the next cycle is charged automatically to your saved payment method.'
                      : current.subscription_status === 'cancel_at_cycle_end' || current.subscription_status === 'cancelled'
                        ? 'Auto-pay is cancelled - no further payments will be taken.'
                        : 'No automatic charge is set up. You can buy a new plan online once this membership expires, or pay at the gym desk.'}
                  </p>
                  {upcoming.autoRenew && current.has_subscription ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => void accountAction('cancel-subscription', {})}
                        disabled={Boolean(actionBusy)}
                        data-testid="cancel-autopay"
                        className="btn btn-ghost py-2 text-sm disabled:opacity-60"
                      >
                        {actionBusy === 'cancel-subscription' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
                        Cancel auto-pay
                      </button>
                      <p className="mt-2 text-xs leading-relaxed text-muted">
                        Cancelling stops all future automatic payments. Your membership stays active until {formatDate(upcoming.date)}.
                      </p>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-muted">No upcoming payment scheduled.</p>
              )}
            </section>

            <section className="card p-5" data-testid="facilities" data-guide-id="account-facilities">
              <p className="kicker flex items-center gap-1.5">
                <CheckCircle2 size={14} aria-hidden /> Facilities you can avail
              </p>
              {current ? (
                facilities.length ? (
                  <ul className="mt-2 space-y-1.5 text-sm text-paper/90">
                    {facilities.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {f}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted">Facilities for this plan are confirmed by the gym desk.</p>
                )
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-muted">Facilities appear here once a plan is active.</p>
              )}
            </section>
          </div>

          {/* Plans */}
          <section className="card p-6" data-guide-id="account-plans">
            <p className="kicker">Plans &amp; membership</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              {me.payments_mode === 'disabled'
                ? 'Online payment is not enabled yet. Request a plan or plan change here and pay at the gym desk (cash / UPI / card) — the team records the payment and activates it.'
                : current
                  ? 'Your membership is active - a new plan can be bought online once it expires. For any change before then, contact the gym desk.'
                  : 'Choose a plan to continue to checkout.'}
            </p>
            {me.plans.length === 0 ? (
              <p className="mt-4 text-sm text-muted">
                No plans are open right now. Call the gym on {SITE.phoneDisplay}.
              </p>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {me.plans.map((p) => {
                  const isCurrent = Boolean(current && current.plan_id === p.id);
                  const feats = asStringList(p.features).slice(0, 4);
                  const busy = actionBusy === `request-plan:${p.id}`;
                  return (
                    <article key={p.id} className={`rounded-2xl border p-4 ${isCurrent ? 'border-volt/50 bg-volt/5' : 'border-line bg-ink/50'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="display-italic text-2xl text-paper">{p.name}</h3>
                        {isCurrent ? (
                          <span className="rounded-full border border-volt/50 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-volt">
                            Current
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm text-paper">
                        {p.price_inr !== null ? <span className="font-display text-xl font-bold text-volt">{formatINR(p.price_inr)}</span> : null}
                        {p.duration_months ? <span className="text-xs text-muted"> / {p.duration_months} month{p.duration_months > 1 ? 's' : ''}</span> : null}
                      </p>
                      {p.description ? <p className="mt-1.5 text-xs leading-relaxed text-muted">{p.description}</p> : null}
                      {feats.length ? (
                        <ul className="mt-3 space-y-1 text-xs text-paper/85">
                          {feats.map((f) => (
                            <li key={f} className="flex items-start gap-1.5">
                              <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-volt" aria-hidden /> {f}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() => void accountAction('request-plan', { plan_id: p.id })}
                        className="btn btn-volt mt-4 w-full py-2 text-sm disabled:opacity-60"
                      >
                        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
                        {isCurrent ? 'Renew this plan' : current ? 'Switch to this plan' : 'Buy this plan'}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* All memberships */}
          <section className="card p-6" data-guide-id="account-memberships">
            <p className="kicker">Membership history</p>
            {me.memberships.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No membership is linked to this account yet.</p>
            ) : (
              <div className="mt-4 grid gap-3">
                {me.memberships.map((m) => (
                  <article key={m.id} className="rounded-2xl border border-line bg-ink/50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-bold text-paper">{m.plan_name || 'Membership'}</h3>
                        <p className="mt-0.5 text-xs text-muted">
                          {m.start_date ? `Started ${formatDate(m.start_date)}` : 'Not started'}
                          {m.expiry_date ? ` · Valid until ${formatDate(m.expiry_date)}` : ''}
                          {m.auto_renew ? ' · Auto-renew on' : ''}
                        </p>
                        {m.requested_plan_name ? (
                          <p className="mt-1 text-xs text-orange">Requested change: {m.requested_plan_name} (pending at gym desk)</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        {m.price_paid_inr !== null ? <span className="font-semibold text-volt">{formatINR(m.price_paid_inr)}</span> : null}
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[0.66rem] font-bold uppercase tracking-wider ${
                            STATUS_STYLES[m.status] || 'border-white/15 bg-white/5 text-muted'
                          }`}
                        >
                          {m.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Members cannot cancel or delete their membership from this page. To stop or change a plan, speak to the gym desk — only an admin
              can cancel a membership or remove a member account.
            </p>
          </section>

          {/* Payments / bills */}
          <section className="card p-6" data-guide-id="account-bills">
            <p className="kicker flex items-center gap-1.5">
              <CreditCard size={14} aria-hidden /> Past payments &amp; bills
            </p>
            {me.payments.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No payments on this account yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-muted">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-3 font-semibold">Date &amp; time</th>
                      <th className="py-2 pr-3 font-semibold">Plan</th>
                      <th className="py-2 pr-3 font-semibold">Amount</th>
                      <th className="py-2 pr-3 font-semibold">Mode</th>
                      <th className="py-2 pr-3 font-semibold">Paid</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 font-semibold">Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {me.payments.map((p) => {
                      const channel = paymentChannel(p.gateway);
                      return (
                        <tr key={p.id} className="border-b border-white/5 last:border-0">
                          <td className="whitespace-nowrap py-3 pr-3 text-xs text-muted">{formatWhen(p.paid_at || p.created_at)}</td>
                          <td className="py-3 pr-3 text-paper">{p.plan_name || '—'}</td>
                          <td className="whitespace-nowrap py-3 pr-3 font-semibold text-paper">{formatINR(p.amount_inr)}</td>
                          <td className="py-3 pr-3 text-paper/85">{paymentModeLabel(p.payment_mode, p.method)}</td>
                          <td className="py-3 pr-3">
                            <span className={`capitalize ${channel === 'offline' ? 'text-orange' : 'text-volt'}`}>{channel === 'offline' ? 'Offline at gym' : 'Online'}</span>
                          </td>
                          <td className="py-3 pr-3 capitalize text-paper/85">{p.status.replace(/_/g, ' ')}</td>
                          <td className="py-3 font-mono text-xs text-muted">
                            {p.razorpay_payment_id || (p.recorded_by_email ? `by ${p.recorded_by_email}` : p.id.slice(0, 8))}
                            {p.reference_note ? <div className="font-sans text-[0.68rem] text-muted">{p.reference_note}</div> : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Need a receipt or have a billing question? Call the gym on{' '}
              <a href={SITE.phoneTel} className="text-volt underline underline-offset-2">
                {SITE.phoneDisplay}
              </a>
              . See our{' '}
              <Link href="/refunds" className="text-volt underline underline-offset-2">
                Refund Policy
              </Link>
              .
            </p>
          </section>
            </>
          ) : (
            <section className="card p-6" data-testid="trainer-profile" data-guide-id="account-trainer-profile">
              <p className="kicker flex items-center gap-1.5">
                <Dumbbell size={14} aria-hidden /> Trainer profile
              </p>
              {me.trainer ? (
                <div className="mt-3 grid gap-5 md:grid-cols-[1fr_1.1fr]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="display-italic text-2xl text-paper">{me.trainer.name}</h2>
                      {me.trainer.verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-volt/50 bg-volt/10 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-volt">
                          <BadgeCheck size={12} aria-hidden /> Verified
                        </span>
                      ) : (
                        <span className="rounded-full border border-line px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-muted">
                          Not verified yet
                        </span>
                      )}
                      {!me.trainer.active ? (
                        <span className="rounded-full border border-orange/50 bg-orange/10 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-orange">
                          Inactive
                        </span>
                      ) : null}
                    </div>
                    {me.trainer.role_title ? <p className="mt-1.5 text-sm font-semibold text-paper/90">{me.trainer.role_title}</p> : null}
                    {me.trainer.specializations.length ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {me.trainer.specializations.map((s) => (
                          <span key={s} className="rounded-full border border-line bg-ink/50 px-2.5 py-1 text-xs text-paper/85">
                            {s}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {me.trainer.bio ? <p className="mt-3 text-sm leading-relaxed text-muted">{me.trainer.bio}</p> : null}
                    <p className="mt-4 text-xs leading-relaxed text-muted">
                      This is your trainer login — it does not have a membership or billing. Your gym admin manages the details on your trainer profile;
                      contact the gym desk to correct them.{' '}
                      <Link href="/trainers" className="text-volt underline underline-offset-2">
                        View trainers page
                      </Link>
                    </p>
                  </div>
                  <div>{photoControl}</div>
                </div>
              ) : (
                <div className="mt-3 space-y-4">
                  <p className="text-sm leading-relaxed text-muted">
                    Your trainer login is active, but no trainer profile is linked to it yet. Ask the gym admin to add{' '}
                    <span className="font-semibold text-paper">{me.profile.email}</span> to your trainer profile.
                  </p>
                  {photoControl}
                </div>
              )}
            </section>
          )}

          {/* Profile */}
          {!isTrainerOnly ? (
          <section className="card p-6" data-guide-id="account-profile">
            <p className="kicker">Profile</p>
            <div className="mt-4">{photoControl}</div>
            <form
              className="mt-4 grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void accountAction('profile', { full_name: editName, phone: editPhone });
              }}
            >
              <div>
                <label htmlFor="pf-name" className="label">
                  Full name
                </label>
                <input id="pf-name" type="text" required minLength={2} maxLength={80} className="field" value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="pf-phone" className="label">
                  Mobile number
                </label>
                <input id="pf-phone" type="tel" inputMode="numeric" required className="field" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted">
                  Date of birth on file: <span className="font-semibold text-paper">{me.profile.date_of_birth ? formatDate(me.profile.date_of_birth) : 'not set'}</span>
                  {' '}· Email: <span className="font-semibold text-paper">{me.profile.email}</span> (contact the gym desk to change these)
                </p>
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={actionBusy === 'profile'} className="btn btn-volt px-5 py-2.5 text-sm disabled:opacity-60">
                  {actionBusy === 'profile' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <UserRound size={15} aria-hidden />} Save profile
                </button>
              </div>
            </form>
          </section>
          ) : null}
        </>
      ) : null}

      {!isTrainerOnly ? (
        <div className="flex flex-wrap gap-3">
          <Link href="/membership" className="btn btn-ghost px-5 py-2.5 text-sm">
            Membership details <ArrowRight size={15} aria-hidden />
          </Link>
          <Link href="/trial" className="btn btn-ghost px-5 py-2.5 text-sm">
            Book a free trial
          </Link>
        </div>
      ) : null}
    </div>
  );
}
