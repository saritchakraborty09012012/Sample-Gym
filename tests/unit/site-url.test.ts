import { describe, expect, it } from 'vitest';
import { resolveSiteUrl } from '@/lib/site-url';

const env = (over: Record<string, string | undefined>): NodeJS.ProcessEnv => ({ ...over }) as NodeJS.ProcessEnv;

describe('resolveSiteUrl', () => {
  it('uses NEXT_PUBLIC_SITE_URL locally (localhost dev)', () => {
    expect(resolveSiteUrl(env({ NEXT_PUBLIC_SITE_URL: 'http://localhost:3000' }))).toBe('http://localhost:3000');
  });

  it('falls back to localhost locally when unset', () => {
    expect(resolveSiteUrl(env({}))).toBe('http://localhost:3000');
  });

  it('strips trailing slashes from the explicit URL locally', () => {
    expect(resolveSiteUrl(env({ NEXT_PUBLIC_SITE_URL: 'http://localhost:3100/' }))).toBe('http://localhost:3100');
  });

  it('on a confidential preview uses the deployment hostname, not the production domain', () => {
    expect(resolveSiteUrl(env({ VERCEL: '1', PREVIEW_MODE: '1', VERCEL_URL: 'club-t3-preview-abc.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'club-t3-gym.vercel.app' }))).toBe('https://club-t3-preview-abc.vercel.app');
  });

  it('on Vercel ignores a localhost NEXT_PUBLIC_SITE_URL and uses the production domain', () => {
    expect(
      resolveSiteUrl(
        env({
          VERCEL: '1',
          NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
          VERCEL_PROJECT_PRODUCTION_URL: 'club-t3-gym.vercel.app',
        }),
      ),
    ).toBe('https://club-t3-gym.vercel.app');
  });

  it('on Vercel uses the production domain when NEXT_PUBLIC_SITE_URL is unset', () => {
    expect(
      resolveSiteUrl(env({ VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'club-t3-gym.vercel.app' })),
    ).toBe('https://club-t3-gym.vercel.app');
  });

  it('on Vercel falls back to VERCEL_URL when the production domain is unavailable', () => {
    expect(
      resolveSiteUrl(env({ VERCEL: '1', VERCEL_URL: 'club-t3-gym-abc123.vercel.app' })),
    ).toBe('https://club-t3-gym-abc123.vercel.app');
  });

  it('on Vercel prefers an explicit non-localhost NEXT_PUBLIC_SITE_URL (custom domain)', () => {
    expect(
      resolveSiteUrl(
        env({
          VERCEL: '1',
          NEXT_PUBLIC_SITE_URL: 'https://www.clubt3gym.example/',
          VERCEL_PROJECT_PRODUCTION_URL: 'club-t3-gym.vercel.app',
        }),
      ),
    ).toBe('https://www.clubt3gym.example');
  });

  it('accepts Vercel host vars with a scheme or trailing slash', () => {
    expect(
      resolveSiteUrl(env({ VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'https://club-t3-gym.vercel.app/' })),
    ).toBe('https://club-t3-gym.vercel.app');
  });

  it('ignores 127.0.0.1 as a localhost value on Vercel too', () => {
    expect(
      resolveSiteUrl(
        env({
          VERCEL: '1',
          NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000',
          VERCEL_PROJECT_PRODUCTION_URL: 'club-t3-gym.vercel.app',
        }),
      ),
    ).toBe('https://club-t3-gym.vercel.app');
  });
});
