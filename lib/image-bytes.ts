/**
 * Shared image byte checks for uploads (magic bytes, not the client-supplied MIME type).
 * Pure module - safe to unit test without a server.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const UPLOAD_BUCKET = 'site-media';

export type ImageType = { mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; ext: string };

/** Detect the real image type from magic bytes so mislabeled uploads are rejected. */
export function sniffImage(bytes: Uint8Array): ImageType | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    b.length >= 6 &&
    b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61
  ) {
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

export function uploadSizeProblem(size: number): string | null {
  if (size <= 0) return 'The selected file is empty.';
  if (size > MAX_UPLOAD_BYTES) return 'Image is too large. Maximum size is 5 MB.';
  return null;
}
