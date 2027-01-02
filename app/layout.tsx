import type { Metadata, Viewport } from 'next';
import '@fontsource/saira-condensed/500.css';
import '@fontsource/saira-condensed/600.css';
import '@fontsource/saira-condensed/700.css';
import '@fontsource/saira-condensed/800.css';
import '@fontsource/saira-condensed/900.css';
import '@fontsource-variable/manrope/wght.css';
import './globals.css';
import './guide.css';
import MetaPixel from '@/components/site/MetaPixel';
import ViewContentTracker from '@/components/site/ViewContentTracker';
import InputRules from '@/components/site/InputRules';
import ConsentBanner from '@/components/site/ConsentBanner';
import GuideWidget from '@/components/guide/GuideWidget';
import { SITE } from '@/lib/site';
import { SITE_URL } from '@/lib/site-url';

const siteUrl = SITE_URL;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Club T3 GYM — Sector 4, Bokaro | Gym & Fitness Centre',
    template: '%s | Club T3 GYM, Sector 4 Bokaro',
  },
  description:
    'Club T3 GYM, Sector 4 Branch — 2nd floor, Shree Mansion, City Centre, Bokaro Steel City (above Kisna Jewellers). Strength, cardio, functional training, studio and yoga. Open Mon–Sat 6 AM–9:30 PM.',
  keywords: [
    'gym in Sector 4 Bokaro',
    'gym in Bokaro',
    'Club T3 GYM',
    'Club T3 GYM Sector 4 Branch',
    'fitness centre Bokaro Steel City',
    'Shree Mansion City Centre Bokaro',
    'gym near City Centre Bokaro',
  ],
  applicationName: 'Club T3 GYM',
  authors: [{ name: 'NoirDemons' }],
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: siteUrl,
    siteName: 'Club T3 GYM — Sector 4 Branch',
    title: 'Club T3 GYM — Sector 4, Bokaro',
    description:
      'Train. Transform. Thrive. 2nd floor, Shree Mansion, City Centre, Sector 4, Bokaro Steel City. Explore the gym in 3D.',
    images: [{ url: '/images/og-cover.jpg', width: 1200, height: 630, alt: 'Club T3 GYM — 2nd floor, Shree Mansion, Sector 4, Bokaro' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Club T3 GYM — Sector 4, Bokaro',
    description: 'Train. Transform. Thrive. 2nd floor, Shree Mansion, City Centre, Sector 4, Bokaro Steel City.',
    images: ['/images/og-cover.jpg'],
  },
  robots: process.env.PREVIEW_MODE === '1' ? { index: false, follow: false, noarchive: true } : { index: true, follow: true },
  alternates: { canonical: '/' },
  icons: { icon: '/favicon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#07080a',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        {/* D-058: parses before the page forms so lowercase/10-digit rules are active even before React hydrates. */}
        <InputRules />
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
        {process.env.PREVIEW_MODE !== '1' ? <MetaPixel /> : null}
        {process.env.PREVIEW_MODE !== '1' ? <ViewContentTracker /> : null}
        {process.env.PREVIEW_MODE !== '1' ? <ConsentBanner /> : null}
        {/* Interactive AI guide is disabled in the read-only client preview. */}
        {process.env.PREVIEW_MODE !== '1' ? <GuideWidget /> : null}
        <noscript>
          {/* Without JavaScript the IntersectionObserver-driven .reveal cards would stay hidden. */}
          <style>{'.reveal{opacity:1 !important;transform:none !important}'}</style>
          <div style={{ padding: 12, textAlign: 'center', background: '#12151a', color: '#f5f7f2' }}>
            {SITE.name} — {SITE.addressLine1}, {SITE.addressLine2}. Call {SITE.phoneDisplay}.
          </div>
        </noscript>
      </body>
    </html>
  );
}
