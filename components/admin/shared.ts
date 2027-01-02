import type { AdminPermission } from '@/lib/admin-permissions';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;

export type AdminInfo = {
  id: string;
  email: string | null;
  name: string | null;
  photo_url?: string | null;
  is_super_admin: boolean;
  permissions: AdminPermission[];
};

/** Save a resource through POST /api/admin/<resource>. Resolves true on success. */
export type SaveResource = (resource: string, body: Record<string, unknown>, successMsg?: string) => Promise<boolean>;

export type TabSave = (body: Row, successMsg?: string) => Promise<boolean>;
