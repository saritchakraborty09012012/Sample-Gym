/**
 * D-057: direct external dashboard links shown in the Admin Dashboard.
 *
 * Only public dashboard URLs - never API keys, secrets or tokens. Right now these point to the
 * current project's own Supabase project, Razorpay Dashboard and Meta Ads Manager ("mere project
 * links"). At handover, replace the three fallback URLs here OR set the NEXT_PUBLIC_ADMIN_*_URL
 * variables on Vercel Production to the gym's own links and redeploy.
 */
export type AdminExternalLink = {
  key: 'supabase' | 'razorpay' | 'meta_ads';
  label: string;
  hint: string;
  url: string;
};

function currentSupabaseRef(): string {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
    const match = /^([a-z0-9-]+)\.supabase\.(co|com)$/i.exec(url.hostname);
    return match?.[1] || '';
  } catch {
    return '';
  }
}

const supabaseRef = currentSupabaseRef();

export const ADMIN_EXTERNAL_LINKS: AdminExternalLink[] = [
  {
    key: 'supabase',
    label: 'Supabase',
    hint: 'Database & storage',
    url: process.env.NEXT_PUBLIC_ADMIN_SUPABASE_URL || (supabaseRef ? `https://supabase.com/dashboard/project/${supabaseRef}` : 'https://supabase.com/dashboard'),
  },
  {
    key: 'razorpay',
    label: 'Razorpay',
    hint: 'Payments, refunds & webhooks',
    url: process.env.NEXT_PUBLIC_ADMIN_RAZORPAY_URL || 'https://dashboard.razorpay.com/app/overview',
  },
  {
    key: 'meta_ads',
    label: 'Meta Ads',
    hint: 'Ads Manager, Pixel & CAPI',
    url: process.env.NEXT_PUBLIC_ADMIN_META_ADS_URL || 'https://www.facebook.com/adsmanager',
  },
];
