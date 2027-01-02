'use client';

import { useMemo } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  expandAdminPermissions,
  groupAdminPermissions,
  toggleAdminPermission,
  type AdminPermission,
} from '@/lib/admin-permissions';

/**
 * D-061: grouped admin permission picker + super-admin switch, shared by the Admins tab and the
 * "Add to admin" section of the trainer form so both grant exactly the same access.
 */
export default function PermissionPicker({
  permissions,
  onChange,
  grantable,
  isSuper,
  onSuperChange,
  canGrantSuper,
  idPrefix = 'perm',
  superLabel = 'Super admin (full access)',
  superHint = 'Super admins can do everything, including adding or removing admins. Only a super admin can grant this. At least one super admin must always remain.',
  superDisabled = false,
}: {
  permissions: AdminPermission[];
  onChange: (next: AdminPermission[]) => void;
  grantable: AdminPermission[];
  isSuper: boolean;
  onSuperChange: (next: boolean) => void;
  canGrantSuper: boolean;
  idPrefix?: string;
  superLabel?: string;
  superHint?: string;
  superDisabled?: boolean;
}) {
  const allowedSet = useMemo(() => new Set(grantable), [grantable]);
  const grouped = useMemo(() => groupAdminPermissions(grantable), [grantable]);
  const current = useMemo(() => expandAdminPermissions(permissions), [permissions]);

  function togglePerm(key: AdminPermission, enabled: boolean) {
    onChange(toggleAdminPermission(current, key, enabled));
  }

  function toggleGroup(keys: AdminPermission[], enabled: boolean) {
    let next = current;
    for (const k of keys) next = toggleAdminPermission(next, k, enabled);
    onChange(next);
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-ink/40 p-3">
        <label className="flex items-start gap-2.5 text-sm text-paper">
          <input
            id={`${idPrefix}-super`}
            type="checkbox"
            checked={isSuper}
            disabled={superDisabled || (!canGrantSuper && !isSuper)}
            onChange={(e) => onSuperChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-volt disabled:opacity-40"
          />
          <span>
            <span className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck size={15} className="text-volt" aria-hidden /> {superLabel}
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted">{superHint}</span>
          </span>
        </label>
      </div>

      {!isSuper ? (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-paper">Permissions</p>
            <p className="text-[0.7rem] text-muted">You can only grant permissions your own account has.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {grouped.map((g) => {
              const keys = g.items.map((i) => i.key);
              const allOn = keys.every((k) => current.includes(k));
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
                      const checked = current.includes(meta.key);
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
          Super admins have full access to every tab, action, export and admin-management tool.
        </p>
      )}
    </div>
  );
}
