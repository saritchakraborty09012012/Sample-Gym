import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { json } from '@/lib/http';
import { adminGate } from '@/lib/auth';
import { getSql } from '@/lib/db';
import type { AdminPermission } from '@/lib/admin-permissions';

export const dynamic = 'force-dynamic';

const BUCKET = 'site-media';
const MAX_BYTES = 5 * 1024 * 1024;

const FOLDERS: Record<string, { permission: AdminPermission; prefix: string }> = {
  updates: { permission: 'updates.edit', prefix: 'updates' },
  gallery: { permission: 'gallery.edit', prefix: 'gallery' },
  trainers: { permission: 'trainers.edit', prefix: 'trainers' },
};

type ImageType = { mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; ext: string };

/** Detect the real image type from magic bytes so mislabeled uploads are rejected. */
function sniffImage(bytes: Uint8Array): ImageType | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) {
    return { mime: 'image/gif', ext: 'gif' };
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ ok: false, error: 'Send the image as multipart form data.' }, 400);
  }

  const folder = String(form.get('folder') || 'updates');
  const target = FOLDERS[folder];
  if (!target) return json({ ok: false, error: 'Unknown upload folder.' }, 400);

  const gate = await adminGate(req, target.permission);
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);
  const admin = gate.user;

  const file = form.get('file');
  if (!(file instanceof File)) return json({ ok: false, error: 'Choose an image file to upload.' }, 400);
  if (file.size <= 0) return json({ ok: false, error: 'The selected file is empty.' }, 400);
  if (file.size > MAX_BYTES) return json({ ok: false, error: 'Image is too large. Maximum size is 5 MB.' }, 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) return json({ ok: false, error: 'Image is too large. Maximum size is 5 MB.' }, 413);
  const type = sniffImage(bytes);
  if (!type) return json({ ok: false, error: 'Only JPG, PNG, WebP or GIF images can be uploaded.' }, 415);
  if (file.type && file.type.toLowerCase() !== type.mime) {
    return json({ ok: false, error: 'The file extension/type does not match the image contents.' }, 415);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return json({ ok: false, error: 'Image uploads are not configured on this deployment (Supabase service key missing).' }, 503);
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const month = new Date().toISOString().slice(0, 7);
  const objectPath = `${target.prefix}/${month}/${Date.now()}-${randomUUID().slice(0, 8)}.${type.ext}`;

  try {
    const { error } = await supabase.storage.from(BUCKET).upload(objectPath, bytes, {
      contentType: type.mime,
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) {
      console.error('[api/admin upload]', error.message);
      const msg = /bucket/i.test(error.message)
        ? 'Storage bucket "site-media" is missing. Run the database migration first.'
        : 'Could not upload the image to storage. Please try again.';
      return json({ ok: false, error: msg }, 502);
    }
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
    try {
      const sql = getSql();
      await sql`insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
        values (${admin.id}, ${admin.email}, 'media.uploaded', 'site-media', ${objectPath}, ${sql.json({ folder, bytes: bytes.byteLength, mime: type.mime } as never)})`;
    } catch (auditErr) {
      console.warn('[api/admin upload] audit log failed:', auditErr instanceof Error ? auditErr.message : auditErr);
    }
    return json({ ok: true, url: data.publicUrl, path: objectPath });
  } catch (err) {
    console.error('[api/admin upload]', err);
    return json({ ok: false, error: 'Could not upload the image. Please try again.' }, 500);
  }
}
