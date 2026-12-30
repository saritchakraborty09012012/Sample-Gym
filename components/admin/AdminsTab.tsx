'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, KeyRound, Pencil, Plus, Send, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import DataTable, { type DataColumn } from './DataTable';
import AdminModal from './AdminModal';
import type { Row, TabSave } from './shared';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ADMIN_PERMISSIONS,
  expandAdminPermissions,
  groupAdminPermissions,
  toggleAdminPermission,
  type AdminPermission,
} from '@/lib/admin-permissions';

type Editor =
  | { mode: 'add'; full_name: string; email: string; password: string; is_super_admin: boolean; permissions: AdminPermission[] }
  | { mode: 'edit'; id: string; full_name: string; email: string; is_super_admin: boolean; permissions: AdminPermission[] };

const inputCls = 'field !py-2 !text-sm';

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint32Array(14);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function permissionSummary(row: Row): string {
  if (row.is_super_admin) return 'Full access — every section and action';
  const perms = expandAdminPermissions(row.permissions);
  if (!perms.length) return 'No section access';
  return groupAdminPermissions(perms)
    .map((g) => `${g.group}: ${g.items.map((i) => i.label.replace(/^(View|Edit|Manage|View and edit) /, '')).join(', ')}`)
    .join(' · ');
}

export default function AdminsTab({
  rows,
  me,
  canManage,
  canExport,
  onSave,
}: {
  rows: Row[];
  me: { id: string; is_super_admin: boolean };
  canManage: boolean;
  canExport: boolean;
  onSave: TabSave;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const superCount = useMemo(() => rows.filter((r) => r.is_super_admin).length, [rows]);
  const myPerms = useMemo<AdminPermission[]>(() => {
    const mine = rows.find((r) => r.id === me.id);
    return mine ? expandAdminPermissions(mine.permissions) : [];
  }, [rows, me.id]);

  /** Permissions this actor is allowed to grant (super admins can grant anything). */
  const grantable = useMemo<AdminPermission[]>(
    () => (me.is_super_admin ? [...ADMIN_PERMISSIONS.map((p) => p.key)] : myPerms),
    [me.is_super_admin, myPerms],
  );

  function openAdd() {
    setFormError('');
    setShowPw(false);
    const defaults = expandAdminPermissions(DEFAULT_ADMIN_PERMISSIONS).filter((p) => grantable.includes(p));
    setEditor({
      mode: 'add',
      full_name: '',
      email: '',
      password: '',
      is_super_admin: false,
      permissions: defaults,
    });
  }

  function openEdit(r: Row) {
    setFormError('');
    setEditor({
      mode: 'edit',
      id: String(r.id),
      full_name: String(r.full_name || ''),
      email: String(r.email || ''),
      is_super_admin: Boolean(r.is_super_admin),
      permissions: expandAdminPermissions(r.permissions),
    });
  }

  function togglePerm(key: AdminPermission, enabled: boolean) {
    setEditor((prev) => (prev ? { ...prev, permissions: toggleAdminPermission(prev.permissions, key, enabled) } : prev));
  }

  function toggleGroup(keys: AdminPermission[], enabled: boolean) {
    setEditor((prev) => {
      if (!prev) return prev;
      let next = prev.permissions;
      for (const k of keys) next = toggleAdminPermission(next, k, enabled);
      return { ...prev, permissions: next };
    });
  }

  async function submit() {
    if (!editor || saving) return;
    if (editor.full_name.trim().length < 2) return setFormError('Enter the admin’s full name.');
    const perms = editor.is_super_admin ? [] : expandAdminPermissions(editor.permissions);
    if (!me.is_super_admin) {
      const extra = perms.filter((p) => !myPerms.includes(p));
      if (extra.length) return setFormError('You can only grant permissions your own admin account has.');
    }
    setFormError('');
    if (editor.mode === 'add') {
      const email = editor.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError('Enter a valid email address.');
      if (editor.password && editor.password.length < 6) return setFormError('Password must be at least 6 characters (Supabase minimum).');
      if (editor.is_super_admin && !me.is_super_admin) return setFormError('Only a super admin can create another super admin.');
      setSaving(true);
      try {
        const ok = await onSave(
          {
            action: 'add',
            full_name: editor.full_name.trim(),
            email,
            password: editor.password,
            is_super_admin: editor.is_super_admin,
            permissions: editor.is_super_admin ? [] : perms,
          },
          editor.is_super_admin ? 'Super admin added.' : 'Admin added with the selected permissions.',
        );
        if (ok) setEditor(null);
      } finally {
        setSaving(false);
      }
      return;
    }
    if (editor.id === me.id && (editor.is_super_admin !== me.is_super_admin || JSON.stringify(perms) !== JSON.stringify(expandAdminPermissions(myPerms)))) {
      return setFormError('You cannot change your own permissions or super-admin flag. Ask another super admin.');
    }
    setSaving(true);
    try {
      const ok = await onSave(
        {
          action: 'update',
          id: editor.id,
          full_name: editor.full_name.trim(),
          permissions: editor.is_super_admin ? [] : perms,
          is_super_admin: editor.is_super_admin,
        },
        'Admin access updated.',
      );
      if (ok) setEditor(null);
    } finally {
      setSaving(false);
    }
  }

  async function sendReset(r: Row) {
    setFormError('');
    await onSave(
      { action: 'send_reset', id: r.id },
      `Password reset email requested for ${r.email}. Supabase’s default emailer only delivers to real inboxes.`,
    );
  }

  async function remove(r: Row) {
    if (!window.confirm(`Remove admin access for ${r.full_name || r.email}?\n\nThe account stays as a normal member login; all admin permissions are removed.`)) return;
    await onSave({ action: 'remove', id: r.id }, 'Admin access removed.');
  }

  const columns: DataColumn<Row>[] = [
    {
      key: 'full_name',
      label: 'Name',
      get: (r) => `${r.full_name || ''} ${r.email || ''}`,
      exportValue: (r) => r.full_name || '',
      render: (r) => (
        <div className="min-w-[140px]">
          <p className="font-semibold text-paper">
            {r.full_name || '—'}
            {r.id === me.id ? <span className="ml-2 rounded-full border border-volt/50 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wide text-volt">You</span> : null}
          </p>
          <p className="text-xs text-muted">{r.email || 'No email'}</p>
        </div>
      ),
    },
    {
      key: 'is_super_admin',
      label: 'Access',
      exportValue: (r) => (r.is_super_admin ? 'Super admin' : 'Custom permissions'),
      render: (r) => (
        <div className="max-w-[420px] min-w-[200px]">
          {r.is_super_admin ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-volt/50 bg-volt/10 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide text-volt">
              <ShieldCheck size={12} aria-hidden /> Super admin
            </span>
          ) : (
            <>
              <span className="inline-block rounded-full border border-line px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide text-paper/80">Staff admin</span>
              <p className="mt-1.5 text-[0.72rem] leading-relaxed text-muted" title={permissionSummary(r)}>
                {permissionSummary(r)}
              </p>
            </>
          )}
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'Added',
      render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtDate(r.created_at)}</span>,
    },
  ];

  const allowedSet = useMemo(() => new Set(grantable), [grantable]);
  const grouped = useMemo(() => groupAdminPermissions(grantable), [grantable]);
  const isSelfEdit = editor?.mode === 'edit' && editor.id === me.id;

  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Admin accounts"
        subtitle="Give staff their own login and tick only the sections they need. Every change is written to the audit log."
        empty="No admin accounts found."
        exportName="admins"
        canExport={canExport}
        initialSort={{ key: 'is_super_admin', dir: 'desc' }}
        toolbarExtra={
          canManage ? (
            <button type="button" onClick={openAdd} className="btn btn-volt px-3 py-1.5 text-xs">
              <UserPlus size={14} aria-hidden /> Add admin
            </button>
          ) : null
        }
        actions={(r) => {
          if (!canManage) return <span className="text-xs text-muted">View only</span>;
          const targetIsSuper = Boolean(r.is_super_admin);
          const protectedBySuper = targetIsSuper && !me.is_super_admin;
          const targetPerms = expandAdminPermissions(r.permissions);
          const canEditTarget = me.is_super_admin || targetPerms.every((p) => myPerms.includes(p));
          const isSelf = r.id === me.id;
          return (
            <>
              {!protectedBySuper && canEditTarget ? (
                <button
                  type="button"
                  onClick={() => openEdit(r)}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt"
                >
                  <Pencil size={12} aria-hidden /> Edit access
                </button>
              ) : null}
              {!protectedBySuper ? (
                <button
                  type="button"
                  onClick={() => void sendReset(r)}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt"
                  title="Send a password reset email"
                >
                  <Send size={12} aria-hidden /> Reset email
                </button>
              ) : null}
              {!isSelf && !protectedBySuper ? (
                <button
                  type="button"
                  onClick={() => void remove(r)}
                  disabled={targetIsSuper && superCount <= 1}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-orange/60 hover:text-orange disabled:cursor-not-allowed disabled:opacity-40"
                  title={targetIsSuper && superCount <= 1 ? 'The last super admin cannot be removed.' : 'Remove admin access'}
                  aria-label={`Remove admin access for ${r.email || r.full_name}`}
                >
                  <Trash2 size={12} aria-hidden />
                </button>
              ) : null}
            </>
          );
        }}
      />

      {!canManage ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted">
          <KeyRound size={13} aria-hidden /> Your admin account can view admins but not add or change them.
        </p>
      ) : null}

      {editor ? (
        <AdminModal
          title={editor.mode === 'add' ? 'Add admin' : `Edit access — ${editor.full_name || editor.email}`}
          subtitle={
            editor.mode === 'add'
              ? 'New admins sign in at /admin with their email and password.'
              : 'Change the name, permissions or super-admin status. Changes apply immediately.'
          }
          onClose={() => setEditor(null)}
          wide
          footer={
            <>
              <button type="button" onClick={() => setEditor(null)} className="btn btn-ghost px-4 py-2 text-sm">
                Cancel
              </button>
              <button type="button" onClick={() => void submit()} disabled={saving} className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60">
                {saving ? 'Saving…' : editor.mode === 'add' ? 'Add admin' : 'Save changes'}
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

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="adm-name">
                  Full name
                </label>
                <input id="adm-name" value={editor.full_name} onChange={(e) => setEditor({ ...editor, full_name: e.target.value })} maxLength={80} className={inputCls} placeholder="e.g. Front desk — Priya" />
              </div>
              {editor.mode === 'add' ? (
                <div>
                  <label className="label" htmlFor="adm-email">
                    Email (login)
                  </label>
                  <input
                    id="adm-email"
                    type="email"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={editor.email}
                    onChange={(e) => setEditor({ ...editor, email: e.target.value.toLowerCase() })}
                    className={`${inputCls} lowercase`}
                    placeholder="name@example.com"
                  />
                </div>
              ) : (
                <div>
                  <label className="label">Email (login)</label>
                  <p className="field !py-2 !text-sm text-muted">{editor.email}</p>
                </div>
              )}
            </div>

            {editor.mode === 'add' ? (
              <div>
                <label className="label" htmlFor="adm-pw">
                  Temporary password
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="adm-pw"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={editor.password}
                    onChange={(e) => setEditor({ ...editor, password: e.target.value })}
                    className={`${inputCls} min-w-[200px] flex-1`}
                    placeholder="At least 6 characters"
                  />
                  <button type="button" onClick={() => setShowPw((v) => !v)} className="btn btn-ghost px-3 py-1.5 text-xs">
                    {showPw ? 'Hide' : 'Show'}
                  </button>
                  <button type="button" onClick={() => { setShowPw(true); setEditor({ ...editor, password: generatePassword() }); }} className="btn btn-ghost px-3 py-1.5 text-xs">
                    Generate
                  </button>
                </div>
                <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">
                  Share it with the admin privately. If this email already belongs to a member account, the password can be left blank to keep their existing one. Admins with a real email address can reset it later using “Forgot password?” on the login page.
                </p>
              </div>
            ) : null}

            <div className="rounded-xl border border-line bg-ink/40 p-3">
              <label className="flex items-start gap-2.5 text-sm text-paper">
                <input
                  type="checkbox"
                  checked={editor.is_super_admin}
                  disabled={!me.is_super_admin && editor.mode === 'edit' && editor.is_super_admin}
                  onChange={(e) => setEditor({ ...editor, is_super_admin: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-volt"
                />
                <span>
                  <span className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck size={15} className="text-volt" aria-hidden /> Super admin (full access)
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                    Super admins can do everything, including adding or removing admins. Only a super admin can grant this. At least one super admin must always remain.
                  </span>
                </span>
              </label>
            </div>

            {!editor.is_super_admin ? (
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-paper">Permissions</p>
                  {!me.is_super_admin ? (
                    <p className="text-[0.7rem] text-muted">You can only grant permissions your own account has.</p>
                  ) : null}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {grouped.map((g) => {
                    const keys = g.items.map((i) => i.key);
                    const allOn = keys.every((k) => editor.permissions.includes(k));
                    return (
                      <fieldset key={g.group} className="rounded-xl border border-line bg-ink/40 p-3">
                        <legend className="flex items-center gap-2 px-1 text-[0.7rem] font-bold uppercase tracking-wider text-paper">
                          {g.group}
                          <button
                            type="button"
                            onClick={() => toggleGroup(keys, !allOn)}
                            className="rounded-full border border-line px-2 py-0.5 text-[0.62rem] font-semibold normal-case tracking-normal text-muted transition-colors hover:border-volt/60 hover:text-volt"
                          >
                            {allOn ? 'Clear' : 'Select all'}
                          </button>
                        </legend>
                        <div className="mt-1 space-y-2">
                          {g.items.map((meta) => {
                            const checked = editor.permissions.includes(meta.key);
                            return (
                              <label key={meta.key} className="flex items-start gap-2 text-sm text-paper/90">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!allowedSet.has(meta.key)}
                                  onChange={(e) => togglePerm(meta.key, e.target.checked)}
                                  className="mt-0.5 h-4 w-4 accent-volt disabled:opacity-40"
                                />
                                <span>
                                  <span className="block leading-tight">{meta.label}</span>
                                  <span className="block text-[0.7rem] leading-snug text-muted">{meta.hint}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    );
                  })}
                </div>
                <p className="mt-2 text-[0.7rem] leading-relaxed text-muted">
                  Choosing an edit permission automatically includes its view permission. Permissions without “Edit”/“Manage” are read-only for that section.
                </p>
              </div>
            ) : (
              <p className="rounded-xl border border-volt/30 bg-volt/5 px-3 py-2.5 text-xs leading-relaxed text-paper">
                <Plus size={13} className="mr-1 inline text-volt" aria-hidden />
                Super admins have full access to every tab, action, export and admin-management tool.
              </p>
            )}

            {editor.mode === 'edit' && isSelfEdit ? (
              <p className="rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-xs leading-relaxed text-paper">
                You are editing your own account. You can change your name, but not your own permissions or super-admin flag — ask another super admin for that.
              </p>
            ) : null}
          </div>
        </AdminModal>
      ) : null}
    </>
  );
}
