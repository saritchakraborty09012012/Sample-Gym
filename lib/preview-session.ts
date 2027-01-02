import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const PREVIEW_COOKIE_NAME = 't3_preview_session';
export const PREVIEW_SESSION_TTL_SECONDS = 4 * 60 * 60;

function secret(): string {
  const value = process.env.PREVIEW_SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error('PREVIEW_SESSION_SECRET must contain at least 32 characters.');
  }
  return value;
}

function sign(value: string): string {
  return createHmac('sha256', secret()).update(value).digest('hex');
}

export function createPreviewSession(nowSeconds = Math.floor(Date.now() / 1000)): string {
  const payload = `v1.${nowSeconds + PREVIEW_SESSION_TTL_SECONDS}.${randomBytes(32).toString('hex')}`;
  return `${payload}.${sign(payload)}`;
}

export function isValidPreviewSession(
  value: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;

  const [version, expiryText, nonce, suppliedSignature] = parts;
  if (!/^\\d{10,}$/.test(expiryText) || !/^[a-f0-9]{64}$/.test(nonce)) return false;
  if (!/^[a-f0-9]{64}$/.test(suppliedSignature)) return false;

  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= nowSeconds) return false;
  if (expiry > nowSeconds + PREVIEW_SESSION_TTL_SECONDS + 60) return false;

  const payload = `${version}.${expiryText}.${nonce}`;
  const expected = Buffer.from(sign(payload), 'hex');
  const supplied = Buffer.from(suppliedSignature, 'hex');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
