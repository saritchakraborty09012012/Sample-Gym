import { describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  ALL_ADMIN_PERMISSIONS,
  DEFAULT_ADMIN_PERMISSIONS,
  expandAdminPermissions,
  groupAdminPermissions,
  hasAdminPermission,
  hasEveryAdminPermission,
  toggleAdminPermission,
  type AdminPermission,
} from '@/lib/admin-permissions';
import { adminAddSchema, adminUpdateSchema, siteUpdateSchema } from '@/lib/validation';
import { csvCell, csvFilename, toCsv } from '@/lib/csv';

describe('admin permissions catalogue', () => {
  it('has unique keys and valid defaults', () => {
    const keys = ADMIN_PERMISSIONS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(DEFAULT_ADMIN_PERMISSIONS.every((p) => keys.includes(p))).toBe(true);
  });

  it('expands edit/manage permissions to include their view permission, in catalogue order', () => {
    const out = expandAdminPermissions(['leads.edit', 'gallery.edit', 'bogus', 42, null]);
    expect(out).toEqual(['leads.view', 'leads.edit', 'gallery.view', 'gallery.edit']);
    expect(expandAdminPermissions(['updates.edit'])).toEqual(['updates.view', 'updates.edit']);
    expect(expandAdminPermissions(['admins.manage'])).toEqual(['admins.view', 'admins.manage']);
  });

  it('handles empty and invalid input safely', () => {
    expect(expandAdminPermissions(null)).toEqual([]);
    expect(expandAdminPermissions('leads.view')).toEqual([]);
    expect(expandAdminPermissions({})).toEqual([]);
    expect(expandAdminPermissions([])).toEqual([]);
  });

  it('super admins bypass permission checks; staff admins do not', () => {
    const superAdmin = { is_super_admin: true, permissions: [] as AdminPermission[] };
    const staff = { is_super_admin: false, permissions: ['leads.view'] as AdminPermission[] };
    expect(hasAdminPermission(superAdmin, 'admins.manage')).toBe(true);
    expect(hasEveryAdminPermission(superAdmin, ['payments.refund', 'audit.view'])).toBe(true);
    expect(hasAdminPermission(staff, 'leads.view')).toBe(true);
    expect(hasAdminPermission(staff, 'leads.edit')).toBe(false);
    expect(hasEveryAdminPermission(staff, ['leads.view', 'leads.edit'])).toBe(false);
    expect(hasAdminPermission(null, 'leads.view')).toBe(false);
  });

  it('toggling edit on adds view; toggling view off removes dependent edit permissions', () => {
    expect(toggleAdminPermission([], 'leads.edit', true)).toEqual(['leads.view', 'leads.edit']);
    expect(toggleAdminPermission(['leads.view', 'leads.edit', 'trials.view'], 'leads.view', false)).toEqual(['trials.view']);
    expect(toggleAdminPermission(['leads.view', 'leads.edit'], 'leads.edit', false)).toEqual(['leads.view']);
    expect(toggleAdminPermission(['payments.view'], 'payments.refund', true)).toEqual(['payments.view', 'payments.refund']);
  });

  it('groups permissions by section in catalogue order', () => {
    const groups = groupAdminPermissions(['leads.edit', 'admins.view', 'dashboard.view']);
    expect(groups.map((g) => g.group)).toEqual(['Dashboard', 'Leads', 'Admins']);
    expect(groups[1].items.map((i) => i.key)).toEqual(['leads.view', 'leads.edit']);
    expect(ALL_ADMIN_PERMISSIONS.length).toBe(ADMIN_PERMISSIONS.length);
  });
});

describe('siteUpdateSchema', () => {
  const base = {
    title: 'Holiday hours',
    body: 'We are closed on Sunday.',
    display_mode: 'popup',
    active: true,
    pinned: false,
    priority: 0,
    dismissible: true,
  };

  it('accepts a minimal popup update', () => {
    const out = siteUpdateSchema.safeParse(base);
    expect(out.success).toBe(true);
  });

  it.each(['popup', 'banner', 'both', 'page'])('accepts display mode %s', (mode) => {
    expect(siteUpdateSchema.safeParse({ ...base, display_mode: mode }).success).toBe(true);
  });

  it('rejects unknown display modes and short titles', () => {
    expect(siteUpdateSchema.safeParse({ ...base, display_mode: 'email' }).success).toBe(false);
    expect(siteUpdateSchema.safeParse({ ...base, title: 'x' }).success).toBe(false);
    expect(siteUpdateSchema.safeParse({ ...base, body: '' }).success).toBe(false);
  });

  it('rejects unsafe link schemes but accepts https and site paths', () => {
    expect(siteUpdateSchema.safeParse({ ...base, link_url: 'javascript:alert(1)' }).success).toBe(false);
    expect(siteUpdateSchema.safeParse({ ...base, link_url: '//evil.example' }).success).toBe(false);
    expect(siteUpdateSchema.safeParse({ ...base, link_url: 'https://example.com/more' }).success).toBe(true);
    expect(siteUpdateSchema.safeParse({ ...base, link_url: '/membership' }).success).toBe(true);
  });

  it('requires link_url when a button label is given', () => {
    expect(siteUpdateSchema.safeParse({ ...base, link_label: 'Read more' }).success).toBe(false);
    expect(siteUpdateSchema.safeParse({ ...base, link_label: 'Read more', link_url: '/updates' }).success).toBe(true);
  });

  it('rejects an end time before the start time', () => {
    const bad = siteUpdateSchema.safeParse({
      ...base,
      starts_at: '2026-12-26T10:00:00.000Z',
      ends_at: '2026-12-25T10:00:00.000Z',
    });
    expect(bad.success).toBe(false);
    const good = siteUpdateSchema.safeParse({
      ...base,
      starts_at: '2026-12-26T10:00:00.000Z',
      ends_at: '2026-12-27T10:00:00.000Z',
    });
    expect(good.success).toBe(true);
  });
});

describe('adminAddSchema / adminUpdateSchema', () => {
  it('lowercases and validates the new admin email', () => {
    const out = adminAddSchema.safeParse({ email: 'Staff@Example.COM', full_name: 'Front Desk', password: 'secret1', permissions: ['leads.view'] });
    expect(out.success).toBe(true);
    if (out.success) expect(out.data.email).toBe('staff@example.com');
    expect(adminAddSchema.safeParse({ email: 'not-an-email', full_name: 'Front Desk' }).success).toBe(false);
  });

  it('validates admin update ids', () => {
    expect(adminUpdateSchema.safeParse({ id: 'abc', full_name: 'Name' }).success).toBe(false);
    expect(adminUpdateSchema.safeParse({ id: '0b1e9d4e-2f6a-4d1e-9b1e-6f6d8c2a1b3c', full_name: 'Name', is_super_admin: true }).success).toBe(true);
  });
});

describe('CSV helpers', () => {
  it('escapes quotes, commas and newlines', () => {
    expect(csvCell('plain')).toBe('"plain"');
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(1200)).toBe('"1200"');
  });

  it('neutralises spreadsheet formula injection', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe(`"'=SUM(A1:A2)"`);
    expect(csvCell('+919876543210')).toBe(`"'+919876543210"`);
    expect(csvCell('-10')).toBe(`"'-10"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
  });

  it('builds an Excel-friendly CSV with BOM, CRLF and column labels', () => {
    const csv = toCsv(
      [
        { name: 'A', amount: 100 },
        { name: 'B, "quoted"', amount: null },
      ],
      [
        { key: 'name', label: 'Name' },
        { key: 'amount', label: 'Amount (INR)' },
      ],
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1)).toBe('"Name","Amount (INR)"\r\n"A","100"\r\n"B, ""quoted""",');
    expect(toCsv([])).toBe('');
  });

  it('uses row keys when no columns are given and builds safe filenames', () => {
    expect(toCsv([{ a: 1, b: 'x' }])).toBe('\uFEFF"a","b"\r\n"1","x"');
    expect(csvFilename('leads', new Date('2026-12-26T09:08:07.000Z'))).toBe('leads-2026-12-26_09-08-07.csv');
  });
});
