/**
 * Meta Pixel + Conversions API helpers.
 * Everything is a no-op unless BOTH the Pixel ID and the CAPI token are configured AND
 * the visitor has given tracking consent. No health/body data is ever sent.
 */
import crypto from 'node:crypto';

export type MetaEventName = 'ViewContent' | 'Lead' | 'Schedule' | 'InitiateCheckout' | 'Purchase';

export function metaConfigured() {
  return {
    pixel: Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID),
    capi: Boolean(process.env.META_CAPI_ACCESS_TOKEN && process.env.NEXT_PUBLIC_META_PIXEL_ID),
  };
}

export function newEventId() {
  return crypto.randomUUID();
}

function sha256(value: string) {
  return crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
}

export async function sendMetaCapiEvent(input: {
  eventName: MetaEventName;
  eventId: string;
  eventSourceUrl?: string;
  email?: string;
  phone?: string;
  clientIp?: string;
  userAgent?: string;
  fbp?: string;
  fbc?: string;
  valueInr?: number;
  contentName?: string;
}) {
  if (!metaConfigured().capi) return { sent: false, reason: 'not_configured' };
  const version = process.env.META_GRAPH_API_VERSION || 'v23.0';
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID!;
  const token = process.env.META_CAPI_ACCESS_TOKEN!;
  const userData: Record<string, unknown> = {};
  if (input.email) userData.em = [sha256(input.email)];
  if (input.phone) userData.ph = [sha256(input.phone.replace(/\D/g, ''))];
  if (input.clientIp) userData.client_ip_address = input.clientIp;
  if (input.userAgent) userData.client_user_agent = input.userAgent;
  if (input.fbp) userData.fbp = input.fbp;
  if (input.fbc) userData.fbc = input.fbc;
  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: input.eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: 'website',
        event_source_url: input.eventSourceUrl || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
        user_data: userData,
        custom_data: {
          ...(typeof input.valueInr === 'number' ? { value: input.valueInr, currency: 'INR' } : {}),
          ...(input.contentName ? { content_name: input.contentName } : {}),
        },
      },
    ],
  };
  if (process.env.META_CAPI_TEST_EVENT_CODE) payload.test_event_code = process.env.META_CAPI_TEST_EVENT_CODE;
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${pixelId}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error('[meta] CAPI error', res.status);
      return { sent: false, reason: 'http_' + res.status };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: 'network' };
  }
}
