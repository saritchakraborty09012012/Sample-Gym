import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { json } from '@/lib/http';
import { adminGate } from '@/lib/auth';
import { getSql } from '@/lib/db';
import { UPLOAD_BUCKET, sniffImage, uploadSizeProblem } from '@/lib/image-bytes';
import type { AdminPermission } from '@/lib/admin-permissions';

export const dynamic = 'force-dynamic';

const FOLDERS: Record<string, { permissions: AdminPermission[]; prefix: string }> = {
  updates: { permissions: ['updates.edit'], prefix: 'updates' },
  gallery: { permissions: ['gallery.edit'], prefix: 'gallery' },
  trainers: { permissions: ['trainers.edit'], prefix: 'trainers' },
  // D-061: admin-managed profile photos (trainers, members, admins). Any of these permissions may upload.
  avatars: { permissions: ['trainers.edit', 'memberships.manage', 'admins.manage'], prefix: 'avatars' },
};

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

  const gate = await adminGate(req, target.permissions);
  if (!gate.ok) return json({ ok: false, error: gate.error }, gate.status);
  const admin = gate.user;

  const file = form.get('file');
  if (!(file instanceof File)) return json({ ok: false, error: 'Choose an image file to upload.' }, 400);
  const sizeErr = uploadSizeProblem(file.size);
  if (sizeErr) return json({ ok: false, error: sizeErr }, file.size > 5 * 1024 * 1024 ? 413 : 400);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > 5 * 1024 * 1024) return json({ ok: false, error: 'Image is too large. Maximum size is 5 MB.' }, 413);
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
    const { error } = await supabase.storage.from(UPLOAD_BUCKET).upload(objectPath, bytes, {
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
    const { data } = supabase.storage.from(UPLOAD_BUCKET).getPublicUrl(objectPath);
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
