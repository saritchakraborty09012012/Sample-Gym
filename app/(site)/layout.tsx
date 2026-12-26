import SiteHeader from '@/components/site/SiteHeader';
import SiteFooter from '@/components/site/SiteFooter';
import MobileActionBar from '@/components/site/MobileActionBar';
import UpdatesOverlay from '@/components/site/UpdatesOverlay';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
      <MobileActionBar />
      {/* Published announcements (popup / banner) are fetched client-side so static pages stay fresh. */}
      <UpdatesOverlay />
    </>
  );
}
