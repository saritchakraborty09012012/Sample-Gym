/**
 * Admin permission catalogue. Pure module (safe to import from both server routes
 * and client components). The server is the source of truth — UI checks only hide
 * controls the signed-in admin cannot use.
 */

export const ADMIN_PERMISSIONS = [
  { key: 'dashboard.view', group: 'Dashboard', label: 'View overview', hint: 'Totals, recent activity and system status.' },
  { key: 'leads.view', group: 'Leads', label: 'View leads', hint: 'See leads with names, phone numbers and UTM source.' },
  { key: 'leads.edit', group: 'Leads', label: 'Edit leads', hint: 'Change lead status, trial flag and notes.' },
  { key: 'trials.view', group: 'Trials', label: 'View trials', hint: 'See free-trial requests and preferred slots.' },
  { key: 'trials.edit', group: 'Trials', label: 'Edit trials', hint: 'Confirm, attend, cancel or annotate trial requests.' },
  { key: 'enquiries.view', group: 'Enquiries', label: 'View enquiries', hint: 'Read contact-form enquiries and messages.' },
  { key: 'enquiries.edit', group: 'Enquiries', label: 'Edit enquiries', hint: 'Move enquiries through new / in-progress / resolved / closed.' },
  { key: 'memberships.view', group: 'Memberships', label: 'View memberships', hint: 'See members, plans, dates and status.' },
  { key: 'memberships.manage', group: 'Memberships', label: 'Manage memberships', hint: 'Activate, mark expiring, expire or cancel memberships.' },
  { key: 'payments.view', group: 'Payments', label: 'View payments', hint: 'See captured, failed and refunded payments.' },
  { key: 'payments.manage', group: 'Payments', label: 'Record offline payments', hint: 'Record cash / UPI / card payments taken at the gym and activate the plan.' },
  { key: 'payments.refund', group: 'Payments', label: 'Refund memberships', hint: 'Mark a membership refunded and issue a gateway/manual refund.' },
  { key: 'plans.view', group: 'Plans', label: 'View plans', hint: 'See membership plans including hidden drafts.' },
  { key: 'plans.edit', group: 'Plans', label: 'Edit plans', hint: 'Create plans and change prices, duration, seats and visibility.' },
  { key: 'offers.view', group: 'Offers', label: 'View offers', hint: 'See offers including hidden drafts.' },
  { key: 'offers.edit', group: 'Offers', label: 'Edit offers', hint: 'Create offers and change terms, validity and visibility.' },
  { key: 'trainers.view', group: 'Trainers', label: 'View trainers', hint: 'See trainer profiles including unverified drafts.' },
  { key: 'trainers.edit', group: 'Trainers', label: 'Edit trainers', hint: 'Add or edit trainer profiles, photos and published state.' },
  { key: 'gallery.view', group: 'Gallery', label: 'View gallery', hint: 'See gallery items including unapproved drafts.' },
  { key: 'gallery.edit', group: 'Gallery', label: 'Edit gallery', hint: 'Add, edit, approve or delete gallery images.' },
  { key: 'updates.view', group: 'Updates', label: 'View updates', hint: 'See announcements including drafts and scheduled ones.' },
  { key: 'updates.edit', group: 'Updates', label: 'Manage updates', hint: 'Write, publish, schedule and delete updates with images.' },
  { key: 'admins.view', group: 'Admins', label: 'View admins', hint: 'See admin accounts, super-admin flags and permissions.' },
  { key: 'admins.manage', group: 'Admins', label: 'Manage admins', hint: 'Add or remove admins, edit permissions and send reset emails.' },
  { key: 'audit.view', group: 'Records', label: 'View audit log', hint: 'See the admin action history and payment webhook ledger.' },
  { key: 'exports.download', group: 'Records', label: 'Export CSV', hint: 'Download CSV exports of data tabs the admin can view.' },
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number]['key'];

export type AdminPermissionMeta = (typeof ADMIN_PERMISSIONS)[number];

export type AdminAccess = {
  is_super_admin: boolean;
  permissions: AdminPermission[];
};

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = ADMIN_PERMISSIONS.map((p) => p.key);

const PERMISSION_KEYS = new Set<string>(ALL_ADMIN_PERMISSIONS);

/** Sensible starting set for a new staff admin (owner can change every box). */
export const DEFAULT_ADMIN_PERMISSIONS: AdminPermission[] = [
  'dashboard.view',
  'leads.view',
  'leads.edit',
  'trials.view',
  'trials.edit',
  'enquiries.view',
  'enquiries.edit',
  'memberships.view',
  'payments.view',
  'payments.manage',
  'updates.view',
];

/** Editing/managing/refunding also implies read access to that section. */
const IMPLIED_BY: Partial<Record<AdminPermission, AdminPermission[]>> = {
  'leads.edit': ['leads.view'],
  'trials.edit': ['trials.view'],
  'enquiries.edit': ['enquiries.view'],
  'memberships.manage': ['memberships.view'],
  'payments.refund': ['payments.view'],
  'payments.manage': ['payments.view'],
  'plans.edit': ['plans.view'],
  'offers.edit': ['offers.view'],
  'trainers.edit': ['trainers.view'],
  'gallery.edit': ['gallery.view'],
  'updates.edit': ['updates.view'],
  'admins.manage': ['admins.view'],
};

export function isAdminPermission(value: unknown): value is AdminPermission {
  return typeof value === 'string' && PERMISSION_KEYS.has(value);
}

/**
 * Clean an arbitrary permission list (from DB jsonb or API body), drop unknown keys,
 * add implied read permissions and return in catalogue order.
 */
export function expandAdminPermissions(input: unknown): AdminPermission[] {
  if (!Array.isArray(input)) return [];
  const set = new Set<AdminPermission>();
  for (const raw of input) if (isAdminPermission(raw)) set.add(raw);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of [...set]) {
      for (const implied of IMPLIED_BY[p] || []) {
        if (!set.has(implied)) {
          set.add(implied);
          changed = true;
        }
      }
    }
  }
  return ALL_ADMIN_PERMISSIONS.filter((p) => set.has(p));
}

/** Toggle one permission and keep implied view permissions consistent both ways. */
export function toggleAdminPermission(list: readonly AdminPermission[], key: AdminPermission, enabled: boolean): AdminPermission[] {
  const set = new Set<AdminPermission>(expandAdminPermissions(list));
  if (enabled) {
    set.add(key);
  } else {
    set.delete(key);
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of [...set]) {
        const implied = IMPLIED_BY[p] || [];
        if (implied.some((i) => !set.has(i))) {
          set.delete(p);
          changed = true;
        }
      }
    }
  }
  return expandAdminPermissions([...set]);
}

/** Group permissions by their UI group, preserving catalogue order. */
export function groupAdminPermissions(list: readonly AdminPermission[]): { group: string; items: AdminPermissionMeta[] }[] {
  const allowed = new Set(expandAdminPermissions(list));
  const groups: { group: string; items: AdminPermissionMeta[] }[] = [];
  for (const meta of ADMIN_PERMISSIONS) {
    if (!allowed.has(meta.key)) continue;
    let bucket = groups.find((g) => g.group === meta.group);
    if (!bucket) {
      bucket = { group: meta.group, items: [] };
      groups.push(bucket);
    }
    bucket.items.push(meta);
  }
  return groups;
}

export function hasAdminPermission(access: AdminAccess | null | undefined, permission: AdminPermission): boolean {
  if (!access) return false;
  if (access.is_super_admin) return true;
  return access.permissions.includes(permission);
}

export function hasEveryAdminPermission(access: AdminAccess | null | undefined, permissions: readonly AdminPermission[]): boolean {
  if (!access) return false;
  if (access.is_super_admin) return true;
  return permissions.every((p) => access.permissions.includes(p));
}

export function permissionMeta(key: AdminPermission): AdminPermissionMeta {
  return ADMIN_PERMISSIONS.find((p) => p.key === key)!;
}
