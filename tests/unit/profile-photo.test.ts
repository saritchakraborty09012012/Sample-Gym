import { describe, expect, it } from 'vitest';
import {
  PROFILE_PHOTO_MAX_LENGTH,
  initialsFor,
  isAllowedPhotoUrl,
  photoUrlProblem,
} from '@/lib/profile-photo';

describe('profile photo URL rules', () => {
  it('allows empty (removes the photo), site paths and http(s) URLs', () => {
    expect(isAllowedPhotoUrl('')).toBe(true);
    expect(isAllowedPhotoUrl('   ')).toBe(true);
    expect(isAllowedPhotoUrl('/images/trainers/coach.jpg')).toBe(true);
    expect(isAllowedPhotoUrl('https://cdn.example.com/a.webp')).toBe(true);
    expect(isAllowedPhotoUrl('http://localhost:3000/a.png')).toBe(true);
    expect(photoUrlProblem('')).toBeNull();
    expect(photoUrlProblem('/images/trainers/coach.jpg')).toBeNull();
    expect(photoUrlProblem('https://cdn.example.com/a.webp')).toBeNull();
  });

  it('rejects dangerous or malformed URLs', () => {
    expect(isAllowedPhotoUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedPhotoUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isAllowedPhotoUrl('//evil.example.com/a.png')).toBe(false);
    expect(isAllowedPhotoUrl('ftp://example.com/a.png')).toBe(false);
    expect(isAllowedPhotoUrl('images/a.png')).toBe(false);
    expect(photoUrlProblem('javascript:alert(1)')).toMatch(/uploaded photo|\/path|https/i);
  });

  it('rejects URLs longer than the limit', () => {
    const long = `https://example.com/${'a'.repeat(PROFILE_PHOTO_MAX_LENGTH)}`;
    expect(isAllowedPhotoUrl(long)).toBe(false);
    expect(photoUrlProblem(long)).toMatch(/too long/i);
  });

  it('builds up to two initials from a name, falling back to email', () => {
    expect(initialsFor('Priya Singh')).toBe('PS');
    expect(initialsFor('Arjun')).toBe('AR');
    expect(initialsFor('  coach ravi kumar ')).toBe('CK');
    expect(initialsFor('', 'trainer.one@example.com')).toBe('TO');
    expect(initialsFor(null, 'coach@example.com')).toBe('CO');
    expect(initialsFor('', '')).toBe('?');
  });
});
