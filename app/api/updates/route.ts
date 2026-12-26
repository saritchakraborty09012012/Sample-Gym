import { getPublicUpdates } from '@/lib/content';

export const dynamic = 'force-dynamic';

/** Public list of live site updates (published, inside their schedule window). No sensitive fields. */
export async function GET() {
  const updates = await getPublicUpdates();
  return new Response(JSON.stringify({ ok: true, updates }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
