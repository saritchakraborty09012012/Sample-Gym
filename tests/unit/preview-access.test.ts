import { describe, expect, it } from 'vitest';
import {
  invitationTokenFromPath,
  isMachineEndpoint,
  isPlausibleInvitationToken,
  isPreviewWallEnabled,
  normalizePathname,
} from '@/lib/preview-access';

const TOKEN = 'a'.repeat(43);

describe('preview access helpers', () => {
  it('enables the wall only for PREVIEW_MODE=1', () => {
    expect(isPreviewWallEnabled({ PREVIEW_MODE: '1' } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(isPreviewWallEnabled({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isPreviewWallEnabled({ PREVIEW_MODE: '0' } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isPreviewWallEnabled({ PREVIEW_MODE: 'true' } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });

  it('accepts only high-entropy shaped invitation tokens', () => {
    expect(isPlausibleInvitationToken(TOKEN)).toBe(true);
    expect(isPlausibleInvitationToken('a'.repeat(31))).toBe(false);
    expect(isPlausibleInvitationToken('a'.repeat(129))).toBe(false);
    expect(isPlausibleInvitationToken('../' + 'a'.repeat(40))).toBe(false);
    expect(isPlausibleInvitationToken(undefined)).toBe(false);
  });

  it('matches only the exact invitation landing path', () => {
    expect(invitationTokenFromPath(`/preview/${TOKEN}`)).toBe(TOKEN);
    expect(invitationTokenFromPath(`/preview/${TOKEN}/`)).toBe(TOKEN);
    expect(invitationTokenFromPath('/preview')).toBeNull();
    expect(invitationTokenFromPath('/preview/short')).toBeNull();
    expect(invitationTokenFromPath(`/preview/${TOKEN}/extra`)).toBeNull();
    expect(invitationTokenFromPath(`/preview/${TOKEN}/../admin`)).toBeNull();
  });

  it('exempts only self-authenticating machine endpoints', () => {
    expect(isMachineEndpoint('/api/payments/webhook')).toBe(true);
    expect(isMachineEndpoint('/api/payments/webhook/')).toBe(true);
    expect(isMachineEndpoint('/api/cron/mechanic')).toBe(true);
    expect(isMachineEndpoint('/api/cron/log-retention')).toBe(true);
    expect(isMachineEndpoint('/api/checkout')).toBe(false);
    expect(isMachineEndpoint('/api/guide/chat')).toBe(false);
    expect(isMachineEndpoint('/api/admin/members')).toBe(false);
    expect(isMachineEndpoint('/admin')).toBe(false);
  });

  it('normalises trailing slashes except for the root path', () => {
    expect(normalizePathname('/api/payments/webhook/')).toBe('/api/payments/webhook');
    expect(normalizePathname('/api/payments/webhook')).toBe('/api/payments/webhook');
    expect(normalizePathname('/')).toBe('/');
  });
});