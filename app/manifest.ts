import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Club T3 GYM — Sector 4 Branch, Bokaro',
    short_name: 'Club T3 GYM',
    description:
      'Club T3 GYM, Sector 4 Branch — gym and fitness centre on the 2nd floor of Shree Mansion, City Centre, Sector 4, Bokaro Steel City.',
    start_url: '/',
    display: 'standalone',
    background_color: '#07090c',
    theme_color: '#07090c',
    icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
