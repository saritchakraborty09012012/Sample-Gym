import { describe, expect, it, vi } from 'vitest';

async function loadLinks(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) vi.stubEnv(key, '');
    else vi.stubEnv(key, value);
  }
  const mod = await import('@/lib/admin-links');
  return mod.ADMIN_EXTERNAL_LINKS;
}

describe('D-057 Admin Dashboard external project links', () => {
  it('points to the exact current Supabase project, Razorpay dashboard and Meta Ads Manager', async () => {
    const links = await loadLinks({
      NEXT_PUBLIC_SUPABASE_URL: 'https://ijrbzqzovqizqfruxwko.supabase.co',
      NEXT_PUBLIC_ADMIN_SUPABASE_URL: undefined,
      NEXT_PUBLIC_ADMIN_RAZORPAY_URL: undefined,
      NEXT_PUBLIC_ADMIN_META_ADS_URL: undefined,
    });
    expect(links.map((l) => l.key)).toEqual(['supabase', 'razorpay', 'meta_ads']);
    expect(links[0].url).toBe('https://supabase.com/dashboard/project/ijrbzqzovqizqfruxwko');
    expect(links[1].url).toBe('https://dashboard.razorpay.com/app/overview');
    expect(links[2].url).toBe('https://www.facebook.com/adsmanager');
  });

  it('can be swapped at handover via the three public env overrides', async () => {
    const links = await loadLinks({
      NEXT_PUBLIC_SUPABASE_URL: 'https://ijrbzqzovqizqfruxwko.supabase.co',
      NEXT_PUBLIC_ADMIN_SUPABASE_URL: 'https://supabase.com/dashboard/project/gym-project-id',
      NEXT_PUBLIC_ADMIN_RAZORPAY_URL: 'https://dashboard.razorpay.com/app/payments',
      NEXT_PUBLIC_ADMIN_META_ADS_URL: 'https://www.facebook.com/adsmanager?act=123456789',
    });
    expect(links.map((l) => l.url)).toEqual([
      'https://supabase.com/dashboard/project/gym-project-id',
      'https://dashboard.razorpay.com/app/payments',
      'https://www.facebook.com/adsmanager?act=123456789',
    ]);
  });

  it('never contains keys, tokens or secrets and always yields https links', async () => {
    const links = await loadLinks({
      NEXT_PUBLIC_SUPABASE_URL: 'https://ijrbzqzovqizqfruxwko.supabase.co',
      NEXT_PUBLIC_ADMIN_SUPABASE_URL: undefined,
      NEXT_PUBLIC_ADMIN_RAZORPAY_URL: undefined,
      NEXT_PUBLIC_ADMIN_META_ADS_URL: undefined,
    });
    for (const link of links) {
      expect(link.url.startsWith('https://')).toBe(true);
      expect(link.url).not.toMatch(/rzp_|sb_secret_|eyJ|access_token|api_key|key_secret/i);
    }
    const fallback = await loadLinks({ NEXT_PUBLIC_SUPABASE_URL: undefined });
    expect(fallback[0].url).toBe('https://supabase.com/dashboard');
  });
});
