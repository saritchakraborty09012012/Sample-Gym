import type { Skill } from '@wappy_ai/core';
import { runInboundGuard } from './security.ts';
import { SUPPORT_SKILL_FRAGMENT, SUPPORT_SKILL_NAME } from './instructions.ts';

export { SUPPORT_SKILL_NAME };

/**
 * The single support skill. Its `respond` hook answers deterministic safety guards BEFORE routing
 * and the model (injection block, sensitive-code safety, refund policy, payment/account status ->
 * site link + "log in to see", greeting/thanks/capabilities). Everything else is routed, grounded
 * with RAG + read-only tools, composed by FreeAI, and reviewed by `reviewComposedReply`.
 *
 * `tools` is intentionally left undefined so the harness picks tools per message with BM25.
 */
export function createSupportSkill(opts: { siteUrl: string; phone?: string }): Skill {
  return {
    name: SUPPORT_SKILL_NAME,
    description: 'Club T3 GYM WhatsApp customer support: public plans, timings, location, trial, programs, trainers, links, and payment/account safety rules.',
    promptFragment: SUPPORT_SKILL_FRAGMENT,
    async respond({ message }) {
      const result = runInboundGuard(message.text, { siteUrl: opts.siteUrl, phone: opts.phone });
      return result.reply;
    },
  };
}
