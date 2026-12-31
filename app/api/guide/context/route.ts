import { json } from '@/lib/http';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { getGuideContext, resolveGuideRole } from '@/lib/guide/service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`guide-context:${ip}`, 90, 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);
  try {
    // Role comes only from the server-verified bearer token (or guest when absent/invalid).
    const role = await resolveGuideRole(req);
    const context = await getGuideContext(role);
    return json(context);
  } catch (err) {
    console.error('[api/guide/context]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'Could not load the guide right now.' }, 500);
  }
}
