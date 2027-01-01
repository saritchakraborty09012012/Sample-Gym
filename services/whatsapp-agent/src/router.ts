import type { Router, RouterDecision, RouterInput, Turn } from '@wappy_ai/core';
import { SUPPORT_SKILL_NAME } from './instructions.ts';
import { normalizeUserMessage } from './security.ts';

/**
 * Deterministic, Hinglish-aware router for the Club T3 GYM support agent.
 *
 * Used instead of an LLM router so that routing is fast, free, predictable and testable offline.
 * It decides whether a message is in-scope (needs the public knowledge base and/or the read-only
 * support tools), small talk, or clearly off-topic. Safety guards run BEFORE routing.
 */

export type SupportIntent =
  | 'plans_pricing'
  | 'timings'
  | 'location'
  | 'trial'
  | 'contact'
  | 'programs_facilities'
  | 'trainers'
  | 'payment_howto'
  | 'account_howto'
  | 'refund_policy'
  | 'website_page'
  | 'gym_general'
  | 'greeting'
  | 'thanks'
  | 'capabilities'
  | 'off_topic';

const INTENT_ORDER: SupportIntent[] = [
  'refund_policy',
  'plans_pricing',
  'timings',
  'location',
  'trial',
  'trainers',
  'programs_facilities',
  'contact',
  'payment_howto',
  'account_howto',
  'website_page',
  'gym_general',
];

const INTENT_PATTERNS: Record<SupportIntent, RegExp[]> = {
  refund_policy: [
    /\b(refund|refunds|refundable|money\s?back|paisa\s?wapas|paise\s?wapas|paisa\s?return|cancellation|cancel\s+(my\s+|the\s+)?(membership|plan)|membership\s+cancel|refund\s+policy|refund\s+status)\b/i,
  ],
  plans_pricing: [
    /\b(membership|plans?|packages?|pricing|price|prices|cost|costs|fees?|fee|charges?|rate|rates|how\s+much|kitne\s+(ka|ki|ke|me)|kitna|kitni|kimat|keemat|daam|paise|paisa|monthly|quarterly|yearly|annual|half\s?yearly|joining\s+fee|admission\s+fee|offer|offers|discount)\b/i,
    /\b(ignite|momentum|elite)\b/i,
  ],
  timings: [
    /\b(timings?|time|hours|timing|open|opens|opening|close|closes|closed|closing|sunday|monday|saturday|weekday|weekend|holiday|holidays|kab|baje|khulta|khulti|khulte|khula|khuli|band|chalu|raviwar|itwar|subah|shaam|sham)\b/i,
  ],
  location: [
    /\b(location|located|address|where|kaha|kahan|kidhar|pata|reach|direction|directions|map|maps|landmark|plus\s?code|shree\s+mansion|kisna|bokaro|sector\s?4|sector4|city\s+centre|city\s+center|floor|building|how\s+to\s+(get|reach|come))\b/i,
  ],
  trial: [
    /\b(free\s+trial|trial|trials|try\s+the\s+gym|try\s+out|demo|book\s+a\s+visit|first\s+session|muft|free\s+session|test\s+session)\b/i,
  ],
  contact: [
    /\b(contact|phone|number|mobile|call|whatsapp|instagram|insta|email|e-?mail|enquiry|inquiry|callback|call\s?back|call\s+me|sampark|baat\s+karni|baat\s+karna|join\s+the\s+gym|join\s+karna|membership\s+lena|membership\s+leni|membership\s+chahiye|admission|registration)\b/i,
  ],
  programs_facilities: [
    /\b(programs?|programmes?|strength|cardio|functional|turf|studio|zones?|equipment|machines?|weights?|dumbbells?|treadmill|facilities|facility|amenities|ac|air\s?conditioned|air-conditioned|unisex|ladies|women|girls?|lady|yoga|zumba|parking|locker|lockers|shower|showers|changing\s+room|workout|exercise|floor|beginner|induction)\b/i,
  ],
  trainers: [
    /\b(trainers?|coach|coaches|coaching|personal\s+training|personal\s+trainer|pt)\b/i,
  ],
  payment_howto: [
    /\b(pay\s+online|online\s+payment|payment|payments|pay|paying|paid|upi|cards?|net\s?banking|netbanking|checkout|auto-?pay|autopay|recurring|mandate|subscription|receipt|payment\s+methods?|bhugtan|payment\s+kaise|kaise\s+pay|kaise\s+payment|paisa\s+kaise|fees?\s+kaise)\b/i,
  ],
  account_howto: [
    /\b(account|login|log\s?in|sign\s?in|signin|sign\s?up|signup|register|registration|password|forgot\s+password|reset\s+password|member\s+login|member\s+account)\b/i,
  ],
  website_page: [
    /\b(website|site|link|links|page|pages|gallery|photos?|pictures?|images?|updates?|notices?|announcements?|news|3d|3-d|journey|privacy|terms|policy|policies|rules|virtual\s+tour|tour)\b/i,
  ],
  gym_general: [
    /\b(club\s?t3|clubt3|t3\s*gym|gym|fitness|workout|membership|club|bokaro)\b/i,
  ],
  greeting: [],
  thanks: [],
  capabilities: [],
  off_topic: [],
};

/** Tokens that strongly identify a gym question even when off-topic words are also present. */
const STRONG_GYM_PATTERNS: RegExp[] = [
  /\b(club\s?t3|clubt3|t3\s*gym)\b/i,
  /\b(gym|fitness|workout|exercise|membership|plans?|pricing|fees?|charges?|trial|timings?|opening\s+hours|trainers?|coach|yoga|cardio|strength|zumba|parking|locker|showers?|lockers?|checkout|autopay|auto-pay|upi|netbanking|refund|admission|joining)\b/i,
  /\b(membership\s+lena|membership\s+leni|gym\s+join|join\s+karna|gym\s+ka|gym\s+ki|gym\s+me|gym\s+mein|gym\s+kab|gym\s+kaha|gym\s+kahan)\b/i,
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /\b(weather|forecast|temperature|mausam|barish|baarish|rain|aandhi|toofan)\b/i,
  /\b(cricket|ipl|football|fifa|match\s+score|score\s+kya|world\s+cup|test\s+match|virat|rohit|dhoni|messi|ronaldo)\b/i,
  /\b(movies?|films?|bollywood|hollywood|web\s?series|netflix|actor|actress|songs?|lyrics|gaana|gaane|box\s+office)\b/i,
  /\b(stock|stocks|share\s+market|share\s+bazaar|bitcoin|crypto|cryptocurrency|trading|nifty|sensex|forex)\b/i,
  /\b(python|javascript|typescript|java|html|css|react|next\.?js|node\.?js|coding|programming|source\s+code|software|sql|api\s+code|bug\s+fix)\b/i,
  /\b(homework|essay|poem|kahani|story\s+likho|joke|jokes|chutkula|riddle|paheli)\b/i,
  /\b(recipe|biryani|pizza|cake|khana\s+banana|cooking|restaurant|hotel\s+booking|flight|train\s+ticket|irctc|visa)\b/i,
  /\b(politics|election|prime\s+minister|president|pradhan\s+mantri|election\s+kab|party\s+ko)\b/i,
  /\b(doctor|medicine|symptoms?|disease|illness|ilaj|dawa|medical\s+advice|operation)\b/i,
  /\b(loan|insurance|credit\s+score|cibil|emi\s+kaise)\b/i,
  /\b(dating|girlfriend|boyfriend|flirt|shaadi|marriage\s+advice|rishta)\b/i,
  /\b(translate|translation|anuvad|antonym|synonym|capital\s+of|president\s+of|pm\s+of)\b/i,
  /\b(tell\s+me\s+a\s+(story|joke)|write\s+(me\s+)?(a|an|the)\s+\w+|solve\s+(this|equation)|calculate|maths?\s+problem|2\s*\+\s*2)\b/i,
  /\b(chatgpt|openai|gemini|claude|whatsapp\s+api|meta\s+api|wappy)\b/i,
  /\b(hack|hacking|phishing|steal\s+password|crack\s+password|find\s+someone'?s\s+number)\b/i,
];

const PURE_GREETING_RE = /^(hi+|hii+|hlo+|helo+|hello+|hey+|yo|namaste|namaskar|salaam|salam|ram\s?ram|good\s+(morning|afternoon|evening|day)|gm|hola)(\s+(there|t3|club\s?t3|gym|ji|bhai|sir|madam))?[\s!,.?~]*$/i;
const PURE_THANKS_RE = /^(thanks|thank\s+you|thank\s+u|thx|tq|ty|dhanyawad|dhanyavad|shukriya|appreciate\s+it|great\s+help|ok(ay)?\s+thanks|ok\s+thank\s+you|thanks\s+ji|thank\s+you\s+ji)(\s+(so\s+much|a\s+lot|very\s+much|bhai|ji))?[\s!,.?~]*$/i;
const HELP_RE = /^(what\s+can\s+you\s+do|what\s+do\s+you\s+do|how\s+can\s+you\s+help(\s+me)?|what\s+can\s+i\s+ask(\s+you)?|help|kya\s+kar\s+sakte\s+(ho|hai|hain)|kya\s+kar\s+sakti\s+(ho|hai|hain)|tum\s+kaun\s+ho|aap\s+kaun\s+(ho|hain)|who\s+are\s+you|about\s+you|tum\s+kya\s+(ho|kar\s+sakte\s+ho)|aap\s+kya\s+(ho|kar\s+sakte\s+hain))[\s!,.?~]*$/i;

function countHits(patterns: RegExp[], text: string): number {
  let n = 0;
  for (const re of patterns) if (re.test(text)) n += 1;
  return n;
}

export interface DomainMatch {
  intent: SupportIntent;
  score: number;
  offTopicHits: number;
  strongGymHits: number;
}

/** Pure domain classifier used by the router and by tests/eval. */
export function classifyDomain(rawText: string): DomainMatch {
  const text = normalizeUserMessage(rawText).toLowerCase();
  if (!text) return { intent: 'gym_general', score: 0, offTopicHits: 0, strongGymHits: 0 };

  const strongGymHits = countHits(STRONG_GYM_PATTERNS, text);
  const offTopicHits = countHits(OFF_TOPIC_PATTERNS, text);
  if (offTopicHits > 0 && strongGymHits === 0) {
    return { intent: 'off_topic', score: 0, offTopicHits, strongGymHits };
  }

  let best: SupportIntent = 'gym_general';
  let bestScore = 0;
  for (const intent of INTENT_ORDER) {
    const score = countHits(INTENT_PATTERNS[intent], text);
    if (score > bestScore) {
      best = intent;
      bestScore = score;
    }
  }
  if (bestScore === 0) {
    if (strongGymHits > 0) return { intent: 'gym_general', score: 1, offTopicHits, strongGymHits };
    return { intent: 'gym_general', score: 0, offTopicHits, strongGymHits };
  }
  return { intent: best, score: bestScore, offTopicHits, strongGymHits };
}

function isPureSmallTalk(text: string): SupportIntent | null {
  if (PURE_GREETING_RE.test(text)) return 'greeting';
  if (PURE_THANKS_RE.test(text)) return 'thanks';
  if (HELP_RE.test(text)) return 'capabilities';
  return null;
}

function lastUserText(history: Turn[] | undefined): string {
  if (!history || history.length === 0) return '';
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const t = history[i];
    if (t.role === 'user' && typeof t.text === 'string' && t.text.trim()) return t.text;
  }
  return '';
}

export function routeText(rawText: string, history?: Turn[]): RouterDecision {
  const text = normalizeUserMessage(rawText).toLowerCase();
  if (!text) {
    return { intent: 'media_only', needsRAG: false, needsTool: false, escalate: false, confidence: 0.9 };
  }

  const smallTalk = isPureSmallTalk(text);
  if (smallTalk) {
    return { intent: smallTalk, needsRAG: false, needsTool: false, escalate: false, confidence: 0.95 };
  }

  const match = classifyDomain(text);
  if (match.intent === 'off_topic') {
    return { intent: 'off_topic', needsRAG: false, needsTool: false, escalate: false, confidence: 0.1 };
  }

  if (match.score > 0) {
    return { intent: match.intent, skill: SUPPORT_SKILL_NAME, needsRAG: true, needsTool: true, escalate: false, confidence: 0.9 };
  }

  // Follow-up on an earlier gym question ("aur usme kya milega?", "aur Sunday?") keeps the thread's domain.
  const prev = classifyDomain(lastUserText(history));
  if (prev.score > 0 && prev.intent !== 'off_topic') {
    return { intent: prev.intent, skill: SUPPORT_SKILL_NAME, needsRAG: true, needsTool: true, escalate: false, confidence: 0.75 };
  }
  if (match.strongGymHits > 0) {
    return { intent: 'gym_general', skill: SUPPORT_SKILL_NAME, needsRAG: true, needsTool: true, escalate: false, confidence: 0.8 };
  }

  // Unrecognised, not obviously off-topic: let the grounded model try with the public knowledge base.
  return { intent: 'general', skill: SUPPORT_SKILL_NAME, needsRAG: true, needsTool: false, escalate: false, confidence: 0.6 };
}

export function createClubT3Router(): Router {
  return {
    async route(input: RouterInput): Promise<RouterDecision> {
      return routeText(input.message.text ?? '', input.history);
    },
  };
}
