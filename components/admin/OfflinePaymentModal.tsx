'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock, Loader2 } from 'lucide-react';
import AdminModal from './AdminModal';
import type { Row, TabSave } from './shared';
import { PAYMENT_MODES, PAYMENT_MODE_LABELS, type PaymentMode } from '@/lib/account-rules';
import { formatINR } from '@/lib/site';

const inputCls = 'field !py-2 !text-sm';

export default function OfflinePaymentModal({
  token,
  onClose,
  onSave,
}: {
  token: string | null;
  onClose: () => void;
  onSave: TabSave;
}) {
  const [members, setMembers] = useState<Row[]>([]);
  const [plans, setPlans] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [planId, setPlanId] = useState('');
  const [mode, setMode] = useState<PaymentMode>('cash');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [mRes, pRes] = await Promise.all([
        fetch('/api/admin/members', { headers, cache: 'no-store' }),
        fetch('/api/admin/plans', { headers, cache: 'no-store' }),
      ]);
      const mOut = (await mRes.json().catch(() => ({}))) as { ok?: boolean; rows?: Row[]; error?: string };
      const pOut = (await pRes.json().catch(() => ({}))) as { ok?: boolean; rows?: Row[]; error?: string };
      if (!mRes.ok || !mOut.ok) {
        setLoadError(mOut.error || 'Could not load members.');
        return;
      }
      if (!pRes.ok || !pOut.ok) {
        setLoadError(pOut.error || 'Could not load plans.');
        return;
      }
      setMembers((mOut.rows || []).filter((r) => r.status !== 'removed'));
      setPlans(
        (pOut.rows || []).filter(
          (r) => r.active && r.terms_status === 'VERIFIED' && Number(r.price_inr) > 0 && r.duration_months !== null && r.duration_months !== undefined,
        ),
      );
    } catch {
      setLoadError('Network error while loading members and plans.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedMember = useMemo(() => members.find((m) => m.email === memberEmail) || null, [members, memberEmail]);
  const selectedPlan = useMemo(() => plans.find((p) => p.id === planId) || null, [plans, planId]);
  const needsPhone = Boolean(selectedMember && !selectedMember.phone);

  async function submit() {
    if (saving) return;
    setFormError('');
    if (!selectedMember) return setFormError('Choose the member who paid.');
    if (!selectedPlan) return setFormError('Choose the plan they paid for.');
    if (needsPhone && !/^(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}$/.test(phone.trim())) {
      return setFormError('This member has no mobile number on file — enter a valid 10-digit mobile number.');
    }
    setSaving(true);
    try {
      const ok = await onSave(
        {
          action: 'record_offline',
          member_email: selectedMember.email,
          plan_id: selectedPlan.id,
          payment_mode: mode,
          member_phone: phone.trim(),
          reference_note: note.trim(),
        },
        `Offline payment recorded for ${selectedMember.email} — ${selectedPlan.name}, ${PAYMENT_MODE_LABELS[mode]}, ${formatINR(Number(selectedPlan.price_inr))}.`,
      );
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminModal
      title="Record offline payment"
      subtitle="Just pick the member, plan and how they paid. The amount and date-time are taken automatically."
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || loading || Boolean(loadError)}
            className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60"
            data-testid="save-offline-payment"
          >
            {saving ? 'Recording…' : 'Record payment & activate'}
          </button>
        </>
      }
    >
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 size={16} className="animate-spin text-volt" aria-hidden /> Loading members and plans…
        </p>
      ) : loadError ? (
        <div className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-paper">
          <p className="flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-orange" aria-hidden /> {loadError}
          </p>
          <button type="button" onClick={() => void load()} className="btn btn-ghost mt-2 px-3 py-1.5 text-xs">
            Try again
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {formError ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-sm text-paper">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-orange" aria-hidden /> {formError}
            </p>
          ) : null}
          {members.length === 0 ? (
            <p className="rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-sm text-paper">
              No members found. Add the member in the Members tab first, then record their payment here.
            </p>
          ) : null}
          {plans.length === 0 ? (
            <p className="rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-sm text-paper">
              No active plan with a confirmed price and duration. Ask a super admin to set up the plan first.
            </p>
          ) : null}

          <div>
            <label className="label" htmlFor="op-member">
              Member
            </label>
            <select
              id="op-member"
              value={memberEmail}
              onChange={(e) => {
                setMemberEmail(e.target.value);
                setPhone('');
              }}
              className={inputCls}
            >
              <option value="">Select member…</option>
              {members.map((m) => (
                <option key={String(m.id)} value={String(m.email)}>
                  {m.full_name ? `${m.full_name} — ` : ''}
                  {m.email}
                  {m.status === 'pending' ? ' (sign-up pending)' : ''}
                </option>
              ))}
            </select>
            {selectedMember ? (
              <p className="mt-1.5 text-xs text-muted">
                {selectedMember.plan_name ? `Current plan: ${selectedMember.plan_name} (${String(selectedMember.membership_status || '').replace(/_/g, ' ')}). ` : 'No active plan yet. '}
                {selectedMember.phone ? `Mobile: ${selectedMember.phone}` : 'No mobile number on file.'}
              </p>
            ) : null}
          </div>

          {needsPhone ? (
            <div>
              <label className="label" htmlFor="op-phone">
                Member mobile number (missing on profile)
              </label>
              <input
                id="op-phone"
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
                placeholder="10-digit mobile number"
              />
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="op-plan">
                Plan
              </label>
              <select id="op-plan" value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls}>
                <option value="">Select plan…</option>
                {plans.map((p) => (
                  <option key={String(p.id)} value={String(p.id)}>
                    {p.name} — {formatINR(Number(p.price_inr))} / {p.duration_months} month{Number(p.duration_months) > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="op-mode">
                Mode of payment
              </label>
              <select id="op-mode" value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} className={inputCls}>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="op-note">
              Note / reference (optional)
            </label>
            <input id="op-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={inputCls} placeholder="e.g. UPI ref 4839… or receipt book no." />
          </div>

          <div className="rounded-xl border border-line bg-ink/40 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted">Amount to record</span>
              <span className="font-display text-xl font-bold text-volt">
                {selectedPlan ? formatINR(Number(selectedPlan.price_inr)) : '—'}
              </span>
            </div>
            <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-muted">
              <Clock size={13} className="mt-0.5 shrink-0 text-volt" aria-hidden />
              Payment date-time is recorded automatically when you save, along with your admin email. If the member already has an active plan:
              same plan extends the expiry from the current expiry date; a different plan switches the plan starting today.
            </p>
          </div>
        </div>
      )}
    </AdminModal>
  );
}
