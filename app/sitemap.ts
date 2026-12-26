import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE.url.replace(/\/$/, '');
  const now = new Date();
  const pages: Array<{ path: string; priority: number; freq: 'weekly' | 'monthly' | 'yearly' }> = [
    { path: '/', priority: 1, freq: 'weekly' },
    { path: '/membership', priority: 0.9, freq: 'weekly' },
    { path: '/programs', priority: 0.8, freq: 'monthly' },
    { path: '/gallery', priority: 0.7, freq: 'monthly' },
    { path: '/updates', priority: 0.6, freq: 'weekly' },
    { path: '/join', priority: 0.7, freq: 'weekly' },
    { path: '/trial', priority: 0.8, freq: 'monthly' },
    { path: '/contact', priority: 0.8, freq: 'monthly' },
    { path: '/trainers', priority: 0.5, freq: 'monthly' },
    { path: '/privacy', priority: 0.3, freq: 'yearly' },
    { path: '/terms', priority: 0.3, freq: 'yearly' },
  ];
  return pages.map((p) => ({
    url: p.path === '/' ? `${base}/` : `${base}${p.path}`,
    lastModified: now,
    changeFrequency: p.freq,
    priority: p.priority,
  }));
}
