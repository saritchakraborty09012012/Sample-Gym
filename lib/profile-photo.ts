/**
 * D-061: optional profile photo rules shared by the account page, admin editors,
 * API routes and unit tests. Pure module (no server or browser imports).
 */

export const PROFILE_PHOTO_MAX_LENGTH = 500;
export const PROFILE_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';

/** Accepts a site-relative path (/...) or a full https URL. Empty string clears the photo. */
export function isAllowedPhotoUrl(value: string): boolean {
  const v = value.trim();
  if (v === '') return true;
  if (v.length > PROFILE_PHOTO_MAX_LENGTH) return false;
  return /^https?:\/\//i.test(v) || /^\/(?!\/)/.test(v);
}

/** Returns a human-readable problem with a photo URL, or null when acceptable. */
export function photoUrlProblem(value: string): string | null {
  const v = (value || '').trim();
  if (v === '') return null;
  if (v.length > PROFILE_PHOTO_MAX_LENGTH) return 'Photo URL is too long.';
  if (!/^https?:\/\//i.test(v) && !/^\/(?!\/)/.test(v)) return 'Use an uploaded photo, a /path or a full https:// URL.';
  return null;
}

/** Up to two initials for a name/email avatar fallback. */
export function initialsFor(name: string | null | undefined, email?: string | null): string {
  const source = (name || '').trim() || (email || '').trim().split('@')[0] || '';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
