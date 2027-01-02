import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const PREVIEW_COOKIE_NAME = 't3_preview_session';
export const PREVIEW_SESSION_TTL_SECONDS = 4 * 60 * 60;
const VERSION = 'v1';
const CLOCK_SKEW_SECONDS = 60;

function readSecret(env: NodeJS.ProcessEnv): string {
  const value = env.PREVIEW_SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error('PREVIEW_SESSION_SECRET must contain at least 32 characters.');
  }
  return value;
}

function sign(payload: string, env: NodeJS.ProcessEnv): string {
  return createHmac('sha256', readSecret(env)).update(payload).digest('hex');
}

/** SHA-256 of the raw invitation token. Only this hash is ever sent to the database. */
export function hashPreviewToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createPreviewSession(
  nowMs: number = Date.now(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  const expiry = Math.floor(nowMs / 1000) + PREVIEW_SESSION_TTL_SECONDS;
  const nonce = randomBytes(32).toString('hex');
  const payload = `${VERSION}.${expiry}.${nonce}`;
  return `${payload}.${sign(payload, env)}`;
}

export function isValidPreviewSession(
  value: string | undefined | null,
  nowMs: number = Date.now(),
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) return false;

  const [version, expiryText, nonce, suppliedSignature] = parts;
  if (!/^\d{10,}$/.test(expiryText) || !/^[a-f0-9]{64}$/.test(nonce)) return false;
  if (!/^[a-f0-9]{64}$/.test(suppliedSignature)) return false;

  const expiry = Number(expiryText);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(expiry) || expiry <= nowSeconds) return false;
  if (expiry > nowSeconds + PREVIEW_SESSION_TTL_SECONDS + CLOCK_SKEW_SECONDS) return false;

  try {
    const payload = `${version}.${expiryText}.${nonce}`;
    const expected = Buffer.from(sign(payload, env), 'hex');
    const supplied = Buffer.from(suppliedSignature, 'hex');
    return expected.length === supplied.length && timingSafeEqual(expected, supplied);
  } catch {
    return false;
  }
}

export function previewSessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: PREVIEW_SESSION_TTL_SECONDS,
  };
}
