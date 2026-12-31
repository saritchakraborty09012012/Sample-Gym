import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const noindexHeaders = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }];

// D-039: 3D journey assets are content-addressed by filename (`.draco.glb` / `_v01` names are bumped on
// every edit; the decoder files are pinned to the installed three.js release), so returning visitors
// never re-download or revalidate them. Bump the filename whenever one of these files changes.
const immutableAssetHeaders = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];
const journeyImageHeaders = [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=604800' }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      // Staff-only admin screens stay out of search engines (also disallowed in robots.ts).
      { source: '/admin', headers: noindexHeaders },
      { source: '/admin/:path*', headers: noindexHeaders },
      // Long-lived caching for the 3D journey payload (models, Draco decoder, sky/poster backdrops).
      { source: '/models/:path*', headers: immutableAssetHeaders },
      { source: '/draco/:path*', headers: immutableAssetHeaders },
      // D-042: CC0 detail maps applied at runtime by components/journey/pbrMaterials.ts (ALL_MAPS keys);
      // bump the key in both the bake script and ALL_MAPS whenever a baked map changes.
      { source: '/textures/pbr/:path*', headers: immutableAssetHeaders },
      { source: '/images/journey-poster.webp', headers: journeyImageHeaders },
      { source: '/images/journey-night-sky.webp', headers: journeyImageHeaders },
      // D-045: representative goal photos and gallery stills - compact WebP files that rarely change.
      { source: '/images/gallery/:path*', headers: journeyImageHeaders },
    ];
  },
};

export default nextConfig;
