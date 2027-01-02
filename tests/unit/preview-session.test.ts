import { afterEach, describe, expect, it } from 'vitest';
import { createPreviewSession, isValidPreviewSession, PREVIEW_SESSION_TTL_SECONDS } from '@/lib/preview-session';

const originalSecret = process.env.PREVIEW_SESSION_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.PREVIEW_SESSION_SECRET;
  else process.env.PREVIEW_SESSION_SECRET = originalSecret;
});

describe('confidential preview sessions', () => {
  it('creates a signed session that remains valid for its four-hour lifetime', () => {
    process.env.PREVIEW_SESSION_SECRET = 'test-secret-with-at-least-32-characters-long';
    const now = 1_800_000_000;
    const session = createPreviewSession(now);
    expect(isValidPreviewSession(session, now)).toBe(true);
    expect(isValidPreviewSession(session, now + PREVIEW_SESSION_TTL_SECONDS - 1)).toBe(true);
    expect(isValidPreviewSession(session, now + PREVIEW_SESSION_TTL_SECONDS)).toBe(false);
  });

  it('rejects a modified signature and malformed payloads', () => {
    process.env.PREVIEW_SESSION_SECRET = 'test-secret-with-at-least-32-characters-long';
    const session = createPreviewSession(1_800_000_000);
    expect(isValidPreviewSession(session.slice(0, -1) + (session.endsWith('0') ? '1' : '0'), 1_800_000_001)).toBe(false);
    expect(isValidPreviewSession('')).toBe(false);
    expect(isValidPreviewSession('v1.1800000000.not-a-nonce.bad')).toBe(false);
  });

  it('rejects sessions signed with another secret', () => {
    process.env.PREVIEW_SESSION_SECRET = 'test-secret-with-at-least-32-characters-long';
    const session = createPreviewSession(1_800_000_000);
    process.env.PREVIEW_SESSION_SECRET = 'different-secret-with-at-least-32-characters';
    expect(isValidPreviewSession(session, 1_800_000_001)).toBe(false);
  });

  it('fails closed when the session secret is missing or too short', () => {
    delete process.env.PREVIEW_SESSION_SECRET;
    expect(() => createPreviewSession(1_800_000_000)).toThrow(/PREVIEW_SESSION_SECRET/);
    process.env.PREVIEW_SESSION_SECRET = 'too-short';
    expect(() => createPreviewSession(1_800_000_000)).toThrow(/PREVIEW_SESSION_SECRET/);
  });
});
