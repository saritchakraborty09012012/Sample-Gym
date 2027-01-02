import { after } from 'next/server';
import { z } from 'zod';
import { json } from '@/lib/http';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import { SCREEN_IMAGE_MAX_CHARS, SCREEN_TEXT_MAX_CHARS } from '@/lib/guide/screen';
import { answerGuideQuestion, persistGuideLog, resolveGuideRole } from '@/lib/guide/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// D-059: allows one downscaled JPEG screenshot (~100-400 KB) plus question/history/page text.
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const chatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  // Path/history/screen are untrusted context only; any role/admin field in the body is ignored by design.
  path: z.string().max(120).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(500),
      }),
    )
    .max(6)
    .optional(),
  screenImage: z.string().max(SCREEN_IMAGE_MAX_CHARS).optional(),
  screenText: z.string().max(SCREEN_TEXT_MAX_CHARS).optional(),
});

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`guide-chat:${ip}`, 30, 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body too large' }, 413);
  }
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body too large' }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return json({ ok: false, error: 'Please type a short question (up to 1000 characters).' }, 400);
  }

  if (process.env.PREVIEW_MODE === '1') {
    const message = parsed.data.message.toLowerCase();
    let reply =
      'I’m T3 Guide, your Club T3 GYM website assistant. I can walk you through the website preview, explain the visible sections, and help you find membership, programs, gallery and free-trial information. This is a presentation demo, so enquiries and payments are not submitted here.';

    if (/membership|plan|price|fee|join/.test(message)) {
      reply =
        'You can explore the Membership section to review the plans and their displayed details. For final availability, confirmed pricing or joining assistance, please contact Club T3 GYM directly. This preview does not submit membership applications or payments.';
    } else if (/trial|free/.test(message)) {
      reply =
        'The Free Trial page explains how to request a trial session. In this confidential presentation, the form is read-only and does not send a booking. The gym can confirm the available dates and timings directly.';
    } else if (/program|training|strength|cardio|yoga|functional/.test(message)) {
      reply =
        'Open Programs to explore the training categories and the information presented for each one. You can also use the guided Tour button to let me point out the main website sections.';
    } else if (/gallery|photo|image|3d|design/.test(message)) {
      reply =
        'The Gallery showcases the visual presentation and gym imagery. You can browse it directly, or tap Tour and I’ll guide you around the website.';
    } else if (/contact|address|location|phone|whatsapp/.test(message)) {
      reply =
        'You can find the gym’s contact details, location and directions on the Contact page. For direct assistance, the listed phone and WhatsApp links are available there.';
    } else if (/tour|show me|guide/.test(message)) {
      reply =
        'Absolutely! Tap the Tour button in this panel and I’ll guide you through the public website sections.';
    }

    return json({
      ok: true,
      reply,
      role: 'guest',
      emotion: 'wave',
      actions: [],
      startTour: false,
    });
  }

  try {
    // CRITICAL: resolve role from the verified bearer token on the server. Never trust body.role/admin flags.
    const role = await resolveGuideRole(req);
    const result = await answerGuideQuestion({
      role,
      message: parsed.data.message,
      path: parsed.data.path,
      history: parsed.data.history,
      screenImage: parsed.data.screenImage,
      screenText: parsed.data.screenText,
    });
    // Log every prompt/response after the response is sent so logging never slows the reply.
    after(() => persistGuideLog(result.log));
    return json(result.response);
  } catch (err) {
    console.error('[api/guide/chat]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'T3 Guide could not answer right now. Please try again or call the gym on 086034 26251.' }, 500);
  }
}
