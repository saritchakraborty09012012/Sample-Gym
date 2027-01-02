/** Client helper for uploading admin media through /api/admin/upload (server holds the service key). */

export type UploadFolder = 'updates' | 'gallery' | 'trainers' | 'avatars';

export async function uploadImage(
  token: string,
  file: File,
  folder: UploadFolder,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  try {
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
    if (!res.ok || !out.ok || !out.url) return { ok: false, error: out.error || 'Upload failed.' };
    return { ok: true, url: out.url };
  } catch {
    return { ok: false, error: 'Network error while uploading the image.' };
  }
}
