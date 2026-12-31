'use client';

import { useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2, UserPlus, XCircle } from 'lucide-react';
import DataTable, { type DataColumn } from './DataTable';
import AdminModal from './AdminModal';
import type { Row, TabSave } from './shared';
import { normalizeEmail, restoreDaysLeft } from '@/lib/account-rules';

const inputCls = 'field !py-2 !text-sm';

function fmtWhen(v: unknown): string {
  if (!v) return '—';
  return String(v).slice(0, 16).replace('T', ' ');
}

function fmtDate(v: unknown): string {
  if (!v) return '—';
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function statusLabel(row: Row): { label: string; tone: 'good' | 'warn' | 'muted' } {
  if (row.status === 'active') return { label: 'Active', tone: 'good' };
  if (row.status === 'removed') return { label: 'Removed', tone: 'warn' };
  return { label: 'Invite pending', tone: 'muted' };
}

export default function MembersTab({
  rows,
  canManage,
  canExport,
  onSave,
  busy,
}: {
  rows: Row[];
  canManage: boolean;
  canExport: boolean;
  onSave: TabSave;
  busy: boolean;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Row | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<Row | null>(null);

  function openAdd() {
    setAddName('');
    setAddEmail('');
    setAddPhone('');
    setFormError('');
    setAddOpen(true);
  }

  async function submitAdd() {
    if (saving) return;
    setFormError('');
    const email = normalizeEmail(addEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError('Enter a valid email address.');
    const phone = addPhone.trim();
    if (phone && !/^(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}$/.test(phone)) {
      return setFormError('Enter a valid 10-digit Indian mobile number, or leave it blank.');
    }
    setSaving(true);
    try {
      const ok = await onSave(
        { action: 'add', email, full_name: addName.trim(), phone },
        'Member email added. They can now sign up at /account/signup with this email.',
      );
      if (ok) setAddOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function confirmRemove() {
    if (!removeTarget || saving) return;
    setSaving(true);
    try {
      const ok = await onSave({ action: 'remove', id: removeTarget.id }, 'Member removed. Restorable for 30 days.');
      if (ok) setRemoveTarget(null);
    } finally {
      setSaving(false);
    }
  }

  async function confirmPurge() {
    if (!purgeTarget || saving) return;
    setSaving(true);
    try {
      const ok = await onSave({ action: 'purge', id: purgeTarget.id }, 'Member permanently deleted from the database.');
      if (ok) setPurgeTarget(null);
    } finally {
      setSaving(false);
    }
  }

  async function restore(r: Row) {
    if (busy) return;
    await onSave({ action: 'restore', id: r.id }, `${r.email} restored. Their membership history is intact.`);
  }

  const columns: DataColumn<Row>[] = [
    {
      key: 'full_name',
      label: 'Member',
      get: (r) => `${r.full_name || ''} ${r.email || ''} ${r.phone || ''}`,
      exportValue: (r) => r.full_name || r.email || '',
      render: (r) => {
        const st = statusLabel(r);
        return (
          <div className="min-w-[180px]">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold text-paper">
              {r.full_name || '—'}
              <span
                className={`rounded-full border px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider ${
                  st.tone === 'good'
                    ? 'border-volt/45 bg-volt/10 text-volt'
                    : st.tone === 'warn'
                      ? 'border-orange/45 bg-orange/10 text-orange'
                      : 'border-line text-muted'
                }`}
              >
                {st.label}
              </span>
            </p>
            <p className="text-xs text-paper/80">{r.email}</p>
            {r.phone ? <p className="text-xs text-muted">{r.phone}</p> : null}
          </div>
        );
      },
    },
    {
      key: 'status',
      label: 'Account state',
      get: (r) => r.status,
      exportValue: (r) => r.status,
      render: (r) => {
        if (r.status === 'removed') {
          const left = restoreDaysLeft(r.restore_until);
          return (
            <div className="min-w-[150px]">
              <p className="text-xs font-semibold text-orange">Removed by {r.removed_by_email || 'admin'}</p>
              <p className="text-xs text-muted">
                {left > 0 ? `Restorable for ${left} more day${left === 1 ? '' : 's'}` : 'Restore window passed — delete permanently'}
              </p>
              {r.removed_at ? <p className="text-[0.68rem] text-muted">on {fmtWhen(r.removed_at)}</p> : null}
            </div>
          );
        }
        if (r.status === 'pending') {
          return (
            <div className="min-w-[140px]">
              <p className="text-xs text-paper/85">Waiting for member to sign up</p>
              <p className="text-[0.68rem] text-muted">Sign up at /account/signup</p>
            </div>
          );
        }
        return (
          <div className="min-w-[120px]">
            <p className="text-xs text-paper/85">Signed up {fmtDate(r.claimed_at || r.created_at)}</p>
            {r.date_of_birth ? <p className="text-[0.68rem] text-muted">DOB {fmtDate(r.date_of_birth)}</p> : null}
          </div>
        );
      },
    },
    {
      key: 'plan_name',
      label: 'Plan',
      render: (r) =>
        r.plan_name ? (
          <span className="text-xs">
            <span className="font-semibold text-paper">{r.plan_name}</span>
            {r.membership_status ? <span className="block text-muted">{String(r.membership_status).replace(/_/g, ' ')}</span> : null}
            {r.expiry_date ? <span className="block text-muted">until {fmtDate(r.expiry_date)}</span> : null}
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'date_of_birth', label: 'DOB', hideByDefault: true, render: (r) => <span className="text-xs text-muted">{fmtDate(r.date_of_birth)}</span> },
    { key: 'added_by_email', label: 'Added by', hideByDefault: true, render: (r) => <span className="text-xs text-muted">{r.added_by_email || '—'}</span> },
    { key: 'created_at', label: 'Added', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.created_at)}</span> },
    { key: 'restore_until', label: 'Restore until', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.restore_until)}</span> },
  ];

  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Members"
        subtitle="Add member emails so they can sign up. Removing a member blocks access immediately and can be restored within 30 days."
        empty="No members yet. Add a member email to get started."
        exportName="members"
        canExport={canExport}
        toolbarExtra={
          canManage ? (
            <button type="button" data-guide-id="admin-members-add" onClick={openAdd} className="btn btn-volt px-3 py-1.5 text-xs">
              <UserPlus size={14} aria-hidden /> Add member
            </button>
          ) : null
        }
        actions={
          canManage
            ? (r) => {
                const removed = r.status === 'removed';
                const left = removed ? restoreDaysLeft(r.restore_until) : 0;
                return (
                  <>
                    {removed && left > 0 ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void restore(r)}
                        className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt disabled:opacity-50"
                      >
                        <RotateCcw size={12} aria-hidden /> Restore
                      </button>
                    ) : null}
                    {removed ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPurgeTarget(r)}
                        className="inline-flex items-center gap-1 rounded-full border border-orange/50 px-2.5 py-1 text-xs font-semibold text-orange transition-colors hover:bg-orange/10 disabled:opacity-50"
                      >
                        <Trash2 size={12} aria-hidden /> Delete permanently
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRemoveTarget(r)}
                        className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-orange/60 hover:text-orange disabled:opacity-50"
                      >
                        <XCircle size={12} aria-hidden /> {r.status === 'pending' ? 'Cancel invite' : 'Remove'}
                      </button>
                    )}
                  </>
                );
              }
            : undefined
        }
      />
      {!canManage ? <p className="mt-3 text-xs text-muted">View only — membership.manage permission is needed to add, remove or restore members.</p> : null}

      {addOpen ? (
        <AdminModal
          title="Add member"
          subtitle="The email is verified on the member sign-up page, then the member sets their date of birth and password."
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <button type="button" onClick={() => setAddOpen(false)} className="btn btn-ghost px-4 py-2 text-sm">
                Cancel
              </button>
              <button type="button" onClick={() => void submitAdd()} disabled={saving} className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60">
                {saving ? 'Adding…' : 'Add member'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {formError ? (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-sm text-paper">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-orange" aria-hidden /> {formError}
              </p>
            ) : null}
            <div>
              <label className="label" htmlFor="mem-email">
                Email (used to sign up)
              </label>
              <input
                id="mem-email"
                type="email"
                value={addEmail}
                onChange={(e) => setAddEmail(normalizeEmail(e.target.value))}
                autoComplete="off"
                className={`${inputCls} lowercase`}
                placeholder="member@example.com"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="mem-name">
                  Full name (optional)
                </label>
                <input id="mem-name" value={addName} onChange={(e) => setAddName(e.target.value)} maxLength={80} className={inputCls} placeholder="e.g. Priya Singh" />
              </div>
              <div>
                <label className="label" htmlFor="mem-phone">
                  Mobile number (optional)
                </label>
                <input id="mem-phone" type="tel" inputMode="numeric" value={addPhone} onChange={(e) => setAddPhone(e.target.value)} className={inputCls} placeholder="10-digit mobile" />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Ask the member to open <span className="font-mono text-paper">/account/signup</span>, enter this email, then create their date of birth and
              password. Adding a mobile number here helps record offline payments at the desk.
            </p>
          </div>
        </AdminModal>
      ) : null}

      {removeTarget ? (
        <AdminModal
          title={removeTarget.status === 'pending' ? 'Cancel member invite?' : 'Remove member?'}
          subtitle={String(removeTarget.email || '')}
          onClose={() => setRemoveTarget(null)}
          footer={
            <>
              <button type="button" onClick={() => setRemoveTarget(null)} className="btn btn-ghost px-4 py-2 text-sm">
                Keep {removeTarget.status === 'pending' ? 'invite' : 'member'}
              </button>
              <button
                type="button"
                onClick={() => void confirmRemove()}
                disabled={saving}
                className="btn btn-orange px-4 py-2 text-sm disabled:opacity-60"
                data-testid="confirm-remove-member"
              >
                {saving ? 'Removing…' : removeTarget.status === 'pending' ? 'Cancel invite' : 'Yes, remove member'}
              </button>
            </>
          }
        >
          <div className="flex items-start gap-3 rounded-xl border border-orange/45 bg-orange/10 px-4 py-3 text-sm leading-relaxed text-paper">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-orange" aria-hidden />
            {removeTarget.status === 'pending' ? (
              <p>
                This invite has not been used yet. Cancelling it deletes the invite email <span className="font-semibold">{removeTarget.email}</span> from
                the list, so they cannot sign up unless an admin adds the email again.
              </p>
            ) : (
              <div className="space-y-2">
                <p>
                  <span className="font-semibold">{removeTarget.full_name || removeTarget.email}</span> loses access immediately, and their sessions are
                  signed out. Their membership and payment history are kept.
                </p>
                <p>
                  You can <span className="font-semibold text-volt">restore this member within 30 days</span>. After 30 days the account and membership
                  are <span className="font-semibold text-orange">permanently deleted from the database</span>.
                </p>
              </div>
            )}
          </div>
        </AdminModal>
      ) : null}

      {purgeTarget ? (
        <AdminModal
          title="Delete member permanently?"
          subtitle={String(purgeTarget.email || '')}
          onClose={() => setPurgeTarget(null)}
          footer={
            <>
              <button type="button" onClick={() => setPurgeTarget(null)} className="btn btn-ghost px-4 py-2 text-sm">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmPurge()}
                disabled={saving}
                className="btn btn-orange px-4 py-2 text-sm disabled:opacity-60"
                data-testid="confirm-purge-member"
              >
                {saving ? 'Deleting…' : 'Delete permanently'}
              </button>
            </>
          }
        >
          <div className="flex items-start gap-3 rounded-xl border border-orange/45 bg-orange/10 px-4 py-3 text-sm leading-relaxed text-paper">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-orange" aria-hidden />
            <p>
              This <span className="font-semibold">cannot be undone</span>. The login, profile and membership records for{' '}
              <span className="font-semibold">{purgeTarget.email}</span> are removed from the database immediately. Payment receipts stay in the ledger
              as anonymous financial records. This also skips the remaining 30-day restore window.
            </p>
          </div>
        </AdminModal>
      ) : null}
    </>
  );
}
