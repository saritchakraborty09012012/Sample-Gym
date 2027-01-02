import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { isValidPreviewSession, PREVIEW_COOKIE_NAME } from '@/lib/preview-session';
import PreviewAccessCard from './preview-access-card';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Confidential Website Preview',
  robots: { index: false, follow: false, noarchive: true },
};

export default async function PreviewInvitationPage({ params }: { params: Promise<{ token: string }> }) {
  if (process.env.PREVIEW_MODE !== '1') notFound();

  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) notFound();

  const cookieStore = await cookies();
  if (isValidPreviewSession(cookieStore.get(PREVIEW_COOKIE_NAME)?.value)) {
    redirect('/');
  }

  return <PreviewAccessCard token={token} />;
}
