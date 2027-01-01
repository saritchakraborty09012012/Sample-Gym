'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { firePixel, newEventId } from '@/lib/tracking-client';

/**
 * Fires the Meta Pixel `ViewContent` event once per client-side route
 * change (Next.js app-router navigation). Gated exactly like every other
 * pixel event: no Pixel when NEXT_PUBLIC_META_PIXEL_ID is unset and no
 * event when the visitor has not granted tracking consent
 * (firePixel checks both). No CAPI call - ViewContent is pixel-side only.
 */
export default function ViewContentTracker() {
  const pathname = usePathname() || '/';
  useEffect(() => {
    firePixel('ViewContent', newEventId(), { content_name: pathname });
  }, [pathname]);
  return null;
}
