import { describe, expect, it } from 'vitest';
import {
  createPreviewSession,
  hashPreviewToken,
  isValidPreviewSession,
  PREVIEW_SESSION_TTL_SECONDS,
  previewSessionCookieOptions,
} from '@/lib/preview-session';

const SECRET = 'test-preview-secret-that-is-longer-than-thirty-two-chars';
function env(secret: string | undefined): NodeJS.ProcessEnv {
  return { PREVIEW_SESSION_SECRET: secret } as unknown as NodeJS.ProcessEnv;
}
const NOW = 1_800_000_000_000;

describe('preview session signing', () => {
  it('creates a valid four-hour session', () => {
    const session = createPreviewSession(NOW, env(SECRET));
    expect(isValidPreviewSession(session, NOW, env(SECRET))).toBe(true);
    expect(isValidPreviewSession(session, NOW + (PREVIEW_SESSION_TTL_SECONDS - 1) * 1000, env(SECRET))).toBe(true);
    expect(isValidPreviewSession(session, NOW + (PREVIEW_SESSION_TTL_SECONDS + 1) * 1000, env(SECRET))).toBe(false);
  });

  it('rejects tampered nonce, expiry and signature', () => {
    const session = createPreviewSession(NOW, env(SECRET));
    const [version, expiry, nonce, signature] = session.split('.');
    const nextExpiry = String(Number(expiry) + 60);
    expect(isValidPreviewSession(`${version}.${nextExpiry}.${nonce}.${signature}`, NOW, env(SECRET))).toBe(false);
    expect(isValidPreviewSession(`${version}.${expiry}.${'0'.repeat(64)}.${signature}`, NOW, env(SECRET))).toBe(false);
    expect(isValidPreviewSession(`${version}.${expiry}.${nonce}.${'0'.repeat(64)}`, NOW, env(SECRET))).toBe(false);
    expect(isValidPreviewSession(`${session}x`, NOW, env(SECRET))).toBe(false);
  });

  it('rejects a session signed with another secret', () => {
    const session = createPreviewSession(NOW, env(SECRET));
    expect(isValidPreviewSession(session, NOW, env('another-secret-that-is-also-longer-than-thirty-two'))).toBe(false);
  });

  it('fails closed when the secret is missing or weak', () => {
    expect(() => createPreviewSession(NOW, env(undefined))).toThrow(/PREVIEW_SESSION_SECRET/);
    expect(() => createPreviewSession(NOW, env('too-short'))).toThrow(/PREVIEW_SESSION_SECRET/);
    expect(isValidPreviewSession('v1.9999999999.' + 'a'.repeat(64) + '.' + 'b'.repeat(64), NOW, env('too-short'))).toBe(false);
    expect(isValidPreviewSession(undefined, NOW, env(SECRET))).toBe(false);
    expect(isValidPreviewSession('', NOW, env(SECRET))).toBe(false);
  });

  it('uses a fresh random nonce for every session', () => {
    expect(createPreviewSession(NOW, env(SECRET))).not.toBe(createPreviewSession(NOW, env(SECRET)));
  });

  it('hashes tokens to the same 64-character hex digest as the issuer', () => {
    const hash = hashPreviewToken('a'.repeat(43));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toBe(hashPreviewToken('a'.repeat(43)));
    expect(hash).not.toBe(hashPreviewToken('b'.repeat(43)));
  });

  it('uses a host-only HTTP-only cookie for four hours', () => {
    expect(previewSessionCookieOptions(true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 4 * 60 * 60,
    });
    expect(previewSessionCookieOptions(false).secure).toBe(false);
  });
});