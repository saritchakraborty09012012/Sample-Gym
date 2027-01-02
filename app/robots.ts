import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  const base = SITE.url.replace(/\/$/, '');

  // A separate preview deployment must never be indexed or advertise the production sitemap.
  if (process.env.PREVIEW_MODE === '1') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/account', '/checkout', '/payment/', '/api/', '/refunds'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
