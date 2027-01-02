import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { json } from '@/lib/http';
import { requireUser } from '@/lib/auth';
import { getSql } from '@/lib/db';
import { UPLOAD_BUCKET, sniffImage, uploadSizeProblem } from '@/lib/image-bytes';

export const dynamic = 'force-dynamic';

/**
 * D-061: signed-in member / admin / trainer uploads or removes their own optional profile photo.
 * The photo is stored in Supabase Storage (site-media/avatars/<user id>/...) and the public URL is
 * saved on profiles, account_registry and (when linked) the trainer row.
 */
export async function POST(req: Request) {
  const authUser = await requireUser(req);
  if (!authUser) return json({ ok: false, error: 'Please sign in to continue.' }, 401);
  if (authUser.deleted) return json({ ok: false, error: 'This account has been removed.' }, 403);
  const user = authUser;

  const sql = getSql();
  const contentType = (req.headers.get('content-type') || '').toLowerCase();

  async function savePhotoUrl(url: string | null, action: string, details: Record<string, unknown> = {}) {
    await sql`update public.profiles set photo_url = ${url}, updated_at = now() where id = ${user.id}`;
    await sql`update public.account_registry set photo_url = ${url}, updated_at = now() where user_id = ${user.id}`;
    if (user.isTrainer) {
      await sql`
        update public.trainers set photo_url = ${url}, updated_at = now()
        where user_id = ${user.id}
           or (user_id is null and ${user.email || ''} <> '' and lower(email) = lower(${user.email || ''}))`;
    }
    await sql`
      insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
      values (${user.id}, ${user.email}, ${action}, 'profiles', ${user.id}, ${sql.json(details as never)})`;
  }

  try {
    // JSON body = remove the current photo.
    if (contentType.includes('application/json')) {
      await savePhotoUrl(null, 'profile.photo_removed', {});
      return json({ ok: true, url: '' });
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return json({ ok: false, error: 'Send the photo as multipart form data.' }, 400);
    }
    const file = form.get('file');
    if (!(file instanceof File)) return json({ ok: false, error: 'Choose an image file to upload.' }, 400);
    const sizeErr = uploadSizeProblem(file.size);
    if (sizeErr) return json({ ok: false, error: sizeErr }, file.size > 5 * 1024 * 1024 ? 413 : 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > 5 * 1024 * 1024) return json({ ok: false, error: 'Image is too large. Maximum size is 5 MB.' }, 413);
    const type = sniffImage(bytes);
    if (!type) return json({ ok: false, error: 'Only JPG, PNG, WebP or GIF images can be uploaded.' }, 415);
    if (file.type && file.type.toLowerCase() !== type.mime) {
      return json({ ok: false, error: 'The file type does not match the image contents.' }, 415);
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return json({ ok: false, error: 'Photo uploads are not configured on this deployment (Supabase service key missing).' }, 503);
    }
    const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const objectPath = `avatars/${user.id}/${Date.now()}-${randomUUID().slice(0, 8)}.${type.ext}`;
    const { error } = await supabase.storage.from(UPLOAD_BUCKET).upload(objectPath, bytes, {
      contentType: type.mime,
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) {
      console.error('[api/account photo]', error.message);
      const msg = /bucket/i.test(error.message)
        ? 'Storage bucket "site-media" is missing. Run the database migration first.'
        : 'Could not upload the photo to storage. Please try again.';
      return json({ ok: false, error: msg }, 502);
    }
    const { data } = supabase.storage.from(UPLOAD_BUCKET).getPublicUrl(objectPath);
    await savePhotoUrl(data.publicUrl, 'profile.photo_updated', { bytes: bytes.byteLength, mime: type.mime, path: objectPath });
    return json({ ok: true, url: data.publicUrl });
  } catch (err) {
    console.error('[api/account photo]', err);
    return json({ ok: false, error: 'Could not save the photo. Please try again.' }, 500);
  }
}
