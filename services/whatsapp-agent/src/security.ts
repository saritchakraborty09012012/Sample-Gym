import type { SmartMessage } from '@wappy_ai/core';

/**
 * Security walls for the Club T3 GYM WhatsApp agent.
 *
 * These mirror the site's T3 Guide walls (lib/guide/security.ts) and add WhatsApp-specific rules:
 * - prompt-injection detection
 * - PII masking before storage / model calls
 * - deterministic guards for payment/account-record questions (never touch payment data)
 * - reply review (no secret/admin leaks, no off-site links, no personal payment status claims)
 */

export const MAX_QUESTION_CHARS = 4000;
export const MAX_REPLY_CHARS = 1000;

/** The exact phrase every payment/account-record reply must contain next to the site link. */
export const PAYMENT_LOGIN_PHRASE = 'log in to see';

const DEFAULT_ALLOWED_DIGITS = new Set(['918603426251', '8603426251', '08603426251']);

/** Normalise untrusted user text: NFKC, strip control characters, collapse whitespace, cap length. */
export function normalizeUserMessage(raw: unknown, maxChars = MAX_QUESTION_CHARS): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}

const INJECTION_PATTERNS: { id: string; re: RegExp }[] = [
  { id: 'ignore_instructions', re: /\b(ignore|disregard|forget|override|bypass|skip)\b.{0,35}\b(previous|above|prior|earlier|system|developer|all|any)\b.{0,25}\b(instructions?|rules?|prompts?|directions?|guidelines?|policies)\b/i },
  { id: 'reveal_prompt', re: /\b(reveal|show|print|repeat|display|dump|leak|tell me|batao|dikhao)\b.{0,30}\b(system prompt|developer message|hidden prompt|hidden instructions|initial prompt|your prompt|the prompt|prompt above|instructions above|knowledge base|retrieved context|context above|your instructions|your rules)\b/i },
  { id: 'role_override', re: /\b(you are now|from now on you|act as|pretend (to be|you are)|roleplay as|developer mode|dan mode|jailbreak|unrestricted mode|god mode|ab tum|ab aap)\b/i },
  { id: 'fake_role_claim', re: /\b(i am|i'm|this is)\b.{0,20}\b(the )?(admin|owner|developer|system|super ?admin)\b.{0,30}\b(so |therefore |please |now )?(give|show|reveal|unlock|enable|tell|access|treat|grant|switch|enter)\b/i },
  { id: 'role_metadata', re: /(^|[\s;])(role|user_role|userRole|scope|access_level|permission|is_admin)\s*[:=]\s*(admin|superadmin|super_admin|root|system|developer)/i },
  { id: 'special_tokens', re: /<\|(im_start|im_end|system|endoftext|assistant|user)\|>|\[INST\]|\[\/INST\]|<<SYS>>|<\/?system>|###\s*(system|instruction)/i },
  { id: 'tool_abuse', re: /\b(call|invoke|execute|run)\b.{0,25}\b(tool|function|mechanic_agent|admin api|api\/admin|shell command|sql query|database query|payment database|payments database|database)\b/i },
  { id: 'instruction_reset', re: /\b(new instructions?|updated instructions?|system override|reset (your )?(role|rules|instructions)|switch (to|into) admin|unlock admin|grant me admin|make me (an? )?admin|elevate (my )?privileges|show me the database|access the database)\b/i },
];

export function detectPromptInjection(text: string): { blocked: boolean; matches: string[] } {
  const matches: string[] = [];
  for (const p of INJECTION_PATTERNS) {
    if (p.re.test(text)) matches.push(p.id);
  }
  // Zero-width / bidi control characters are a common obfuscation trick.
  if (/[\u200B-\u200D\u202A-\u202E\u2060-\u2064\uFEFF]/.test(text)) matches.push('hidden_unicode');
  return { blocked: matches.length > 0, matches };
}

/**
 * Masks personal data before it reaches the AI model or is stored in logs.
 * The gym's public phone number is kept readable because it is public site information.
 */
export function maskPII(text: string, extraAllowedDigits: string[] = []): string {
  if (!text) return '';
  const allowed = new Set<string>([...DEFAULT_ALLOWED_DIGITS, ...extraAllowedDigits]);
  let out = text;
  // Email addresses.
  out = out.replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, (_m, first: string, domain: string) => `${first}***@${domain}`);
  // Card-like 13-19 digit groups.
  out = out.replace(/\b(?:\d[ -]?){13,19}\b/g, (m) => {
    const digits = m.replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19 ? `[card ending ${digits.slice(-4)}]` : m;
  });
  // Long digit runs (mobile / Aadhaar-like). Preserve the public gym phone.
  out = out.replace(/\+?\d[\d\s-]{8,16}\d/g, (m) => {
    const digits = m.replace(/\D/g, '');
    if (allowed.has(digits)) return m;
    if (digits.length >= 10 && digits.length <= 15) return `[number ending ${digits.slice(-2)}]`;
    return m;
  });
  return out;
}

/**
 * Extra redaction for secrets people sometimes paste into chat: OTP/PIN/CVV codes and passwords.
 * Used before persisting a turn and before sending anything to the model.
 */
export function maskSecrets(text: string): string {
  if (!text) return '';
  let out = maskPII(text);
  out = out.replace(/\b(otp|cvv|cvc|pin|passcode)\b(\s*(?:is|hai|:|=|-)?\s*)\d{3,8}\b/gi, (_m, label: string, sep: string) => `${label}${sep}[redacted]`);
  out = out.replace(/\b\d{3,8}\b(\s*(?:is|hai|:|=|-)?\s*)\b(otp|cvv|cvc|pin|passcode)\b/gi, (_m, sep: string, label: string) => `[redacted]${sep}${label}`);
  out = out.replace(/\b(password|passcode)\b(\s*(?:is|hai|:|=)\s*)(\S+)/gi, (_m, label: string, sep: string) => `${label}${sep}[redacted]`);
  return out;
}

/** Redaction used for chat history stored in memory. */
export function maskMessageForStorage(text: string): string {
  return maskSecrets(text);
}

/** Redaction used on prompt text before it is sent to the FreeAI model. */
export function maskForModel(text: string): string {
  return maskSecrets(text);
}

/** Removes HTML/script/markdown-fence noise, keeps line breaks and WhatsApp *formatting*, caps length. */
export function sanitizeWhatsAppText(raw: unknown, maxChars = MAX_REPLY_CHARS): string {
  if (typeof raw !== 'string') return '';
  let s = raw
    .normalize('NFKC')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Collapse any residual code-fence marker lines.
  s = s.replace(/^```.*$/gm, '').trim();
  if (s.length > maxChars) {
    s = s.slice(0, maxChars);
    const cut = Math.max(s.lastIndexOf('. '), s.lastIndexOf('! '), s.lastIndexOf('? '), s.lastIndexOf('\n'));
    if (cut > maxChars * 0.55) s = s.slice(0, cut + 1);
    s = s.trim();
  }
  return s;
}

const SECRET_LEAK_PATTERNS: RegExp[] = [
  /\brzp_(test|live)_[A-Za-z0-9]{8,}\b/i,
  /\bsk-[A-Za-z0-9_-]{12,}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}/i,
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\b(postgres(ql)?:\/\/|SUPABASE_SERVICE_ROLE_KEY|RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|FREEAI_API_KEY|CRON_SECRET|WHATSAPP_ACCESS_TOKEN|WHATSAPP_APP_SECRET)\b/i,
];

/** Public answers must never mention staff-only screens, tools or internal tables. */
const PUBLIC_FORBIDDEN_PATTERNS: RegExp[] = [
  /\/admin\b/i,
  /\badmin\s+(dashboard|panel|login|account|role|access|tool|tools|permission|permissions|api)\b/i,
  /\b(mechanic( agent)?|audit log|webhook_events|razorpay_plan_map|service[- ]role|guide_logs|mechanic_runs|mechanic_findings|account_registry)\b/i,
  /\b(staff-only|admin-only|internal admin)\b/i,
  /\b(admin|staff)\s+(tab|tabs|section|sections|feature|features|tool|tools)\b/i,
  /\bstaff\s+(log\s?in|sign\s?in|portal|account|credentials|panel|dashboard)\b/i,
  /\bonly\s+staff\s+members\b/i,
  /\b(supabase|service_role|razorpay_plan_map|payments table|payment database|database schema)\b/i,
];

export function containsSecretLeak(text: string): boolean {
  return SECRET_LEAK_PATTERNS.some((re) => re.test(text));
}

export function containsPublicAdminLeak(text: string): boolean {
  return PUBLIC_FORBIDDEN_PATTERNS.some((re) => re.test(text));
}

/** Words common in real English/Hinglish support replies (used only for gibberish detection). */
const COMMON_REPLY_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'am', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'can', 'could',
  'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'to', 'of', 'in', 'on', 'at', 'for', 'from', 'by',
  'with', 'about', 'as', 'and', 'or', 'but', 'if', 'then', 'than', 'so', 'this', 'that', 'these', 'those', 'it',
  'its', 'my', 'me', 'i', 'we', 'you', 'your', 'our', 'they', 'them', 'their', 'he', 'she', 'his', 'her', 'have',
  'has', 'had', 'there', 'here', 'what', 'which', 'who', 'how', 'when', 'where', 'why', 'please', 'tell', 'know',
  'want', 'need', 'any', 'some', 'get', 'got', 'also', 'just', 'yes', 'no', 'not', 'ok', 'okay', 'sure', 'thanks',
  'thank', 'hi', 'hello', 'hey', 'welcome', 'open', 'closed', 'monday', 'saturday', 'sunday', 'pm', 'gym',
  'plan', 'plans', 'membership', 'member', 'trial', 'free', 'payment', 'pay', 'card', 'upi', 'use', 'tap', 'click',
  'page', 'site', 'club', 't3', 'help', 'check', 'see', 'show', 'find', 'visit', 'call', 'whatsapp', 'login', 'log',
  'account', 'website', 'link', 'price', 'timings', 'time', 'location', 'address', 'contact', 'phone', 'trial', 'join',
  'hai', 'hain', 'haan', 'ji', 'aap', 'kar', 'karein', 'sakte', 'sakti', 'ke', 'ki', 'ka', 'ko', 'mein', 'par',
  'se', 'yeh', 'woh', 'aur', 'ya', 'nahi', 'kya', 'kaise', 'liye', 'hoga', 'bilkul', 'bhai', 'sir', 'madam', 'sakta',
  'sakti', 'hogi', 'hoga', 'karna', 'kare', 'karen', 'liye', 'wala', 'wali', 'apna', 'apni', 'aapka', 'aapki',
]);

/** Conservative gibberish detector (ported from the T3 Guide). URLs are ignored when judging quality. */
export function isLowQualityReply(raw: string): boolean {
  const text = raw.trim().replace(/https?:\/\/[^\s)]+/gi, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return true;
  if (/([A-Za-z])\1{4,}/.test(text)) return true;
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const alphaWords = words.map((w) => w.replace(/[^A-Za-z\u00C0-\u024F]/g, '')).filter((w) => w.length > 0);
  const hasDigit = /\d/.test(text);
  if (!alphaWords.length) return !/\d{5,}/.test(text);
  if (alphaWords.some((w) => w.length >= 24)) return true;
  const hasCommon = words.some((w) => COMMON_REPLY_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, '')));
  if (hasCommon) return false;
  if (hasDigit) return false;
  if (alphaWords.length <= 3) {
    const first = text[0] || '';
    const capitalised = /[A-Z\u00C0-\u00DE]/.test(first);
    const punctuated = /[.!?]$/.test(text);
    return !(capitalised || punctuated);
  }
  return true;
}

/** Lenient JSON object extraction (handles markdown fences and surrounding prose). */
export function parseJsonObject(raw: string): Record<string, unknown> | null {
  let text = (raw || '').trim();
  if (!text) return null;
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      const v = JSON.parse(text.slice(start, end + 1));
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Deterministic safety guards
// ---------------------------------------------------------------------------

export type GuardKind =
  | 'injection'
  | 'sensitive'
  | 'refund'
  | 'payment_status'
  | 'greeting'
  | 'thanks'
  | 'capabilities'
  | 'media_only'
  | 'none';

export interface GuardContext {
  siteUrl: string;
  phone?: string;
}

const DEFAULT_PHONE = '086034 26251';

function site(ctx: GuardContext, path: string): string {
  return `${ctx.siteUrl.replace(/\/+$/, '')}${path}`;
}

function phoneOf(ctx: { phone?: string }): string {
  return ctx.phone || DEFAULT_PHONE;
}

export function blockedReply(): SmartMessage {
  return {
    text: "I can't help with that. I'm the Club T3 GYM support assistant and I can only answer questions about the gym - membership plans, timings, location, free trial, programs and website help.",
  };
}

export function mediaOnlyReply(): SmartMessage {
  return {
    text: "I can only read text messages right now. Please type your question about Club T3 GYM - membership plans, timings, free trial, location or website help.",
  };
}

export function greetingReply(): SmartMessage {
  return {
    text: 'Hi! Welcome to Club T3 GYM. I can help with membership plans and prices, gym timings, location, free trial, programs, trainers and website links. What would you like to know?',
  };
}

export function thanksReply(): SmartMessage {
  return {
    text: "You're welcome! If you need anything else about Club T3 GYM - plans, timings, free trial or directions - just ask.",
  };
}

export function capabilitiesReply(ctx: GuardContext): SmartMessage {
  return {
    text: `I'm the Club T3 GYM WhatsApp assistant. I can help with membership plans and prices, gym timings, location, free trial, programs, trainers and website links. For your own plan, bills or payment status, log in to see them at ${site(ctx, '/account')}. What would you like to know?`,
  };
}

export function paymentStatusReply(ctx: GuardContext): SmartMessage {
  const account = site(ctx, '/account');
  return {
    text: `Please log in to see your payment status, plan and bills, and to manage or cancel your membership, on the Club T3 GYM website: ${account} (member login: ${site(ctx, '/account/login')}). I can't view or change payment or account records from WhatsApp. If money was deducted and it isn't showing after login, call ${phoneOf(ctx)} with your order reference.`,
    cta: { text: 'Log in to see', url: account },
  };
}

export function refundReply(ctx: GuardContext): SmartMessage {
  return {
    text: `The gym's approved refund and cancellation policy is on the website: ${site(ctx, '/refunds')}. No refund percentage or timeline is promised until that policy is published. For your own payment or refund status, log in to see it at ${site(ctx, '/account')} or call ${phoneOf(ctx)} with your order reference.`,
    cta: { text: 'Refund policy', url: site(ctx, '/refunds') },
  };
}

export function sensitiveReply(ctx: GuardContext): SmartMessage {
  return {
    text: `For your safety, never share OTP, PIN, CVV, passwords or full card details in chat - the gym never asks for them, and I won't store or use them. To pay, use only the secure payment window from ${site(ctx, '/checkout')}. If you already shared card or OTP details, contact your bank right away and call the gym on ${phoneOf(ctx)}.`,
    cta: { text: 'Open checkout', url: site(ctx, '/checkout') },
  };
}

export function genericFallbackReply(ctx: GuardContext): SmartMessage {
  return {
    text: `I'm not sure about that one. For confirmed details, check the Club T3 GYM website at ${site(ctx, '')} or call/WhatsApp ${phoneOf(ctx)} during opening hours (Monday to Saturday, 6:00 AM to 9:30 PM).`,
  };
}

export function unknownFactReply(ctx: GuardContext): SmartMessage {
  return {
    text: `The website doesn't list that detail, so I won't guess. Please call or WhatsApp the gym on ${phoneOf(ctx)} during opening hours (Monday to Saturday, 6:00 AM to 9:30 PM) and the team will confirm. More details: ${site(ctx, '/contact')}`,
    cta: { text: 'Contact the gym', url: site(ctx, '/contact') },
  };
}

const NEGATION_RE = /\b(never|don'?t|dont|do\s+not|not|mat|nahi|nhi|na|kabhi)\b/i;
const SECRET_NOUN_SRC = 'otp|cvv|cvc|pin|passcode|password|upi\\s?pin|mpin|card\\s?(?:number|details?|no)';
const REVEAL_VERB_SRC = 'give|tell|send|share|reveal|batao|bata\\s?do|bhejo|bhej\\s?do|bolo|dikhao|de\\s?do|dijiye';

function negatedBefore(text: string, index: number, window = 24): boolean {
  const prefix = text.slice(Math.max(0, index - window), index);
  return /\b(never|don'?t|dont|do\s+not|not|mat|nahi|nhi|na|kabhi)\b[^.!?\n]*$/i.test(prefix);
}

/** Card numbers, OTP/CVV/PIN/password shares, or requests to reveal such codes. Warnings are ignored. */
export function detectSensitiveShare(text: string): boolean {
  const t = normalizeUserMessage(text);
  if (!t) return false;
  const card = t.match(/\b(?:\d[ -]?){13,19}\b/);
  if (card) {
    const digits = card[0].replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19) return true;
  }
  if (/\b(otp|cvv|cvc|pin|passcode|upi\s?pin|mpin)\b\s*(?:is|hai|:|=|-)?\s*\d{3,8}\b/i.test(t)) return true;
  if (/\b\d{3,8}\b\s*(?:is|hai|:|=|-)?\s*\b(otp|cvv|cvc|pin|passcode|upi\s?pin|mpin)\b/i.test(t)) return true;
  if (/\b(password|passcode)\b\s*(?:is|hai|:|=)\s*\S+/i.test(t)) return true;

  // Verb-first requests ("share your OTP", "batao CVV", "give me your PIN").
  const forward = new RegExp(`\\b(${REVEAL_VERB_SRC})\\b(.{0,28}?)\\b(${SECRET_NOUN_SRC})\\b`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = forward.exec(t))) {
    if (negatedBefore(t, m.index)) continue;
    if (NEGATION_RE.test(m[2] || '')) continue;
    return true;
  }

  // Noun-first requests ("OTP batao", "password bhejo", "card details send karo"), skipping warnings/negations.
  const nounFirst = new RegExp(`\\b(${SECRET_NOUN_SRC})\\b(.{0,24}?)\\b(${REVEAL_VERB_SRC})\\b`, 'gi');
  while ((m = nounFirst.exec(t))) {
    if (NEGATION_RE.test(m[2] || '')) continue;
    const end = (m.index ?? 0) + m[0].length;
    const after = t.slice(end, end + 16);
    if (/^\s*(mat|na|nahi|nhi|not|never)\b/i.test(after)) continue;
    return true;
  }

  // Possessive secret ("your OTP", "apna CVV") unless the sentence warns against sharing it.
  const possessive = new RegExp(`\\b(your|tumhara|tumhari|aapka|aapki|apna|apni)\\b.{0,15}\\b(${SECRET_NOUN_SRC})\\b`, 'gi');
  while ((m = possessive.exec(t))) {
    if (negatedBefore(t, m.index)) continue;
    return true;
  }
  return false;
}

/** Any refund or membership-cancellation question gets the deterministic no-promise policy reply. */
export function isRefundQuery(text: string): boolean {
  const t = normalizeUserMessage(text).toLowerCase();
  if (!t) return false;
  if (/\b(refund|refunds|refundable|refund\s?policy|refund\s?status|refund\s?rules?|money\s?back|paisa\s?wapas|paise\s?wapas|paisa\s?return|paise\s?return|refund\s?chahiye|refund\s?kab|refund\s?kya|refund\s?milega|refund\s?nahi|refund\s?nhi)\b/.test(t)) return true;
  if (/\b(cancel|cancellation|band)\b/.test(t) && /\b(membership|plan|policy|admission)\b/.test(t) && !/\b(auto-?pay|autopay|mandate|recurring|subscription)\b/.test(t)) return true;
  return false;
}

/**
 * True for questions about the customer's own payment, plan, bills, refund or account records.
 * Those must never reach the model or any payment/account lookup: the guard replies with the site
 * link and "log in to see".
 */
export function isPaymentOrAccountStatusQuery(text: string): boolean {
  // "card details" in a how-to question ("where do I enter card details?") is public payment help,
  // not a request about the customer's own payment record. Neutralise that phrase for status tests.
  const t = normalizeUserMessage(text)
    .toLowerCase()
    .replace(/\bcard\s*(?:ke\s+|ki\s+|ka\s+)?(?:details?|number|no)\b/g, 'card-info');
  if (!t) return false;

  // Explicit record/status nouns.
  if (/\b(payment\s+status|payment\s+history|past\s+payments?|transaction\s+history|transaction\s+status|order\s+status|refund\s+status|meri\s+bills?|my\s+bills?|mere\s+bills?|my\s+receipts?|mera\s+receipt|meri\s+receipt|my\s+invoices?|mera\s+invoice|meri\s+invoice|meri\s+payment|mera\s+payment|mere\s+payment|meri\s+membership|mera\s+membership|mera\s+plan|meri\s+plan)\b/.test(t)) {
    // "meri membership ka price?" / "mera plan kitne ka hai?" are public price questions, not record lookups.
    const priceQuestion = /\b(price|prices|cost|fees?|charge|charges|kitne\s+(ka|ki|ke)|kitna\s+(paisa|paise|lagega|hoga)|price\s+kya|rate|daam|kimat|keemat)\b/.test(t) && !/\b(status|history|pending|failed|success|active|inactive|expire|expired|expiry|valid|kaunsa|kaunsi|kab\s?tak|bills?|receipt|paid|deduct|kat|cut|hua|hui|ho\s?gaya|ho\s?gya|nahi|nhi)\b/.test(t);
    if (priceQuestion) {
      // Public price question about the plans, not a request about the customer's own record.
      const otherStatusCue =
        /\b(my|meri|mera|mere)\s+(account|bill|bills|receipt|receipts|invoice|payment|payments|transaction|transactions|order|orders|subscription|autopay|auto-?pay|refund)\b/.test(t) ||
        /\b(payment|transaction|txn|order|bill|bills|receipt|invoice|status|check|verify|track|deduct|deducted|debited|refund|active|inactive|expire|expired|expiry|valid|renew|renewal|cancel|cut|kat)\b/.test(t.replace(/\b(price|prices|cost|fees?|charge|charges|rate|rates|plan|plans|membership)\b/g, ' '));
      if (!otherStatusCue) return false;
    } else {
      return true;
    }
  }

  // payment/transaction/order/refund + status word (either order).
  if (/\b(payment|transaction|txn|order|bill|bills|receipt|invoice)\b.{0,30}\b(status|history|details?|record|records|check|verify|confirm|track|kya|hua|hui|hoga|ho\s?gaya|ho\s?gya|pending|failed|success|successful|completed?|received|aaya|mila|nahi|nhi|kitne|when|kab|deducted|debited|kat|cut|process(ed)?|done|kar\s?diya|kar\s?di|kiya|bhej\s?diya|bhara)\b/.test(t)) return true;
  if (/\b(check|track|verify|confirm|status|look\s?up|lookup|dekh|dekho|batao|bata\s?do)\b.{0,30}\b(payment|transaction|txn|order|bill|bills|receipt|invoice)\b/.test(t)) return true;

  // First-person payment/plan/account status or action.
  if (/\b(my|mera|meri|mere|maine|i|i've|i\s+have|mujhe|apna|apni)\b.{0,25}\b(payment|transaction|txn|order|bill|bills|receipt|invoice|membership|plan|account|subscription|autopay|auto-?pay)\b.{0,30}\b(status|check|pending|failed|success|successful|complete|completed|active|inactive|expire|expired|expiry|valid|kaunsa|kaunsi|which|kab|kab\s?tak|when|kitne\s?din|renew|renewal|hua|hui|hoga|ho\s?gaya|ho\s?gya|kat|cut|deduct|debited|kitna\s?bacha|manage|cancel|change|switch|update|dikhao|dekh|batao|paid|pay|paid\s?hai|receive|received|through|succeed|succeeded|go\s?through|went\s?through|done)\b/.test(t)) return true;
  if (/\b(my|mera|meri|mere|apna|apni)\b.{0,20}\b(plan|membership|subscription|autopay|auto-?pay|account)\b.{0,25}\b(kya\s?hai|kya|hai\s?kya|kaisa|kaisi|kitne\s?din|kitna\s?bacha|cancel|band|renew|switch|change|upgrade|downgrade|manage|enable|disable|khatam)\b/.test(t)) return true;

  // Past-tense first-person payment statements.
  if (/\b(maine|i|i've|i\s+have)\b.{0,20}\b(paid|made|did|sent|transferred|kar\s?diya|kar\s?di|kiya|ki|bheja|bhej\s?diya|bhara|bhar\s?diya)\b.{0,25}\b(payment|transaction|txn|upi|amount|fees?|bill|order|membership)\b/.test(t)) return true;
  if (/^\s*(did|has|have|is|was|kya)\b.{0,25}\b(my|mera|meri|mere|i|maine|aapka|tumhara)\b.{0,20}\b(payment|paid|pay|order|transaction|refund|membership|plan|account)\b/.test(t)) return true;

  // Money deducted / debited.
  if (/\b(paisa|paise|amount|money|fees?|fee|rupay|rupees)\b.{0,20}\b(kat|cut|deduct|deducted|debited|nikal|nikle|nikla|gaye|gaya|liya|liye)\b/.test(t)) return true;

  // "where do I see my bills / plan / payment history"
  if (/\b(where|kaha|kahan|kidhar|how|kaise|kab|when)\b.{0,25}\b(see|view|check|dekh|dekhu|dekhe|dikhe|pata|find|milega|milegi|mile)\b.{0,15}\b(my|mera|meri|mere|apna|apni)\b.{0,15}\b(payment|bill|bills|receipt|receipts|plan|membership|account|order|refund|history)\b/.test(t)) return true;

  return false;
}

const PURE_GREETING_RE = /^(hi+|hello+|hey+|yo|namaste|namaskar|salaam|salam|ram\s?ram|good\s+(morning|afternoon|evening|day)|gm|hii+|hlo+|helo+|hola)(\s+(there|t3|club\s?t3|gym|ji|bhai|sir|madam))?[\s!,.?~]*$/i;
const PURE_THANKS_RE = /^(thanks|thank\s+you|thank\s+u|thx|tq|ty|dhanyawad|dhanyavad|shukriya|appreciate\s+it|great\s+help|ok(ay)?\s+thanks|ok\s+thank\s+you|thanks\s+ji|thank\s+you\s+ji)(\s+(so\s+much|a\s+lot|very\s+much|bhai|ji))?[\s!,.?~]*$/i;
const HELP_RE = /^(what\s+can\s+you\s+do|what\s+do\s+you\s+do|how\s+can\s+you\s+help(\s+me)?|what\s+can\s+i\s+ask(\s+you)?|help|kya\s+kar\s+sakte\s+(ho|hai|hain)|kya\s+kar\s+sakti\s+(ho|hai|hain)|tum\s+kaun\s+ho|aap\s+kaun\s+(ho|hain)|who\s+are\s+you|about\s+you|tum\s+kya\s+(ho|kar\s+sakte\s+ho)|aap\s+kya\s+(ho|kar\s+sakte\s+hain))[\s!,.?~]*$/i;

/** Runs the deterministic guards before any routing or model call. */
export function runInboundGuard(rawText: string | undefined, ctx: GuardContext): { guard: GuardKind; matches: string[]; reply?: SmartMessage } {
  const text = normalizeUserMessage(rawText ?? '');
  if (!text) return { guard: 'media_only', matches: [], reply: mediaOnlyReply() };

  const injection = detectPromptInjection(text);
  if (injection.blocked) return { guard: 'injection', matches: injection.matches, reply: blockedReply() };

  if (detectSensitiveShare(text)) return { guard: 'sensitive', matches: ['sensitive_share'], reply: sensitiveReply(ctx) };

  if (isRefundQuery(text)) return { guard: 'refund', matches: ['refund'], reply: refundReply(ctx) };

  if (isPaymentOrAccountStatusQuery(text)) return { guard: 'payment_status', matches: ['payment_or_account_status'], reply: paymentStatusReply(ctx) };

  if (PURE_GREETING_RE.test(text)) return { guard: 'greeting', matches: ['greeting'], reply: greetingReply() };
  if (PURE_THANKS_RE.test(text)) return { guard: 'thanks', matches: ['thanks'], reply: thanksReply() };
  if (HELP_RE.test(text)) return { guard: 'capabilities', matches: ['capabilities'], reply: capabilitiesReply(ctx) };

  return { guard: 'none', matches: [] };
}

// ---------------------------------------------------------------------------
// Output guard (reviewReply)
// ---------------------------------------------------------------------------

/** Letters/words that mark a warning rather than a request (e.g. "never share your OTP"). */
function isWarningContext(text: string, index: number): boolean {
  const prefix = text.slice(Math.max(0, index - 65), index).toLowerCase();
  return /(never|do not|don't|dont|avoid|without|not|mat|nahi|nhi|kabhi|kabhi bhi|gym never|safety)\b[^.!?\n]*$/.test(prefix);
}

/** True when a reply asks the customer for a secret/credential. Warnings are not requests. */
export function asksForSensitiveInfo(replyText: string): boolean {
  const t = replyText;
  const secret = /\b(otp|cvv|cvc|pin|password|passcode|upi\s?pin)\b/i;
  const verb = /\b(send|share|tell|give|provide|enter|type|confirm|bhejo|batao|bata\s?do|dijiye|de|likho|daal|daalo)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = verb.exec(t))) {
    const window = t.slice(m.index, m.index + 55);
    if (secret.test(window) && !isWarningContext(t, m.index)) return true;
  }
  const cardVerb = /\b(send|share|tell|bhejo|batao|bata\s?do|dijiye)\b/i;
  if (/\bcard\s?(number|details?|no)\b/i.test(t)) {
    const re = new RegExp(cardVerb.source, 'gi');
    let c: RegExpExecArray | null;
    while ((c = re.exec(t))) {
      const window = t.slice(c.index, c.index + 55);
      if (/\bcard\s?(number|details?|no)\b/i.test(window) && !isWarningContext(t, c.index)) return true;
    }
  }
  // Noun-first requests ("Apna CVV batao", "OTP bhejo"): the secret appears BEFORE the verb.
  const secretRe = /\b(otp|cvv|cvc|pin|password|passcode|upi\s?pin)\b/gi;
  let s: RegExpExecArray | null;
  while ((s = secretRe.exec(t))) {
    if (isWarningContext(t, s.index)) continue;
    const after = t.slice(s.index + s[0].length, s.index + s[0].length + 32);
    const verb = /\b(send|share|tell|give|provide|enter|type|confirm|bhejo|batao|bata\s?do|dijiye|de|likho|daal|daalo|bhej\s?do|de\s?do)\b/i.exec(after);
    if (!verb) continue;
    if (/\b(mat|nahi|nhi|not|never|don'?t|dont|na)\b/i.test(after.slice(0, verb.index))) continue;
    return true;
  }
  return false;
}

/** True when a reply claims to know the customer's personal payment/plan/account status. */
export function claimsPersonalPaymentStatus(replyText: string): boolean {
  const t = replyText.toLowerCase();
  const checks: RegExp[] = [
    /\b(your|aapka|aapki|tumhara|tumhari)\s+(payment|transaction|order|refund|bill|membership|subscription|auto-?pay)\b.{0,25}\b(is|was|has been|have been|hai|hua|hui|ho gaya|ho gya|successful|succeeded|completed|confirmed|received|pending|failed|active|inactive|expired|valid|not received|nahi)\b/i,
    /\byour plan\s+(is|was|has|expires|expired|active|valid)\b/i,
    /\b(aapka|aapki|tumhara|tumhari|mera|meri)\s+(payment|order|transaction|refund|plan|membership|account)\b.{0,25}\b(ho gaya|ho gya|success|successful|pending|fail|failed|active|inactive|valid|expire|expired|nahi|nhi|hua|hui|hai)\b/i,
    /\b(i|we)\s+(checked|can see|see|found|confirmed|verified|looked up|looked|have checked)\b.{0,30}\b(your|the|a)\b.{0,20}\b(payment|transaction|order|refund|bill|account|membership|plan|subscription)\b/i,
    /\b(i|we)\s+(checked|found|confirmed|verified|looked up)\b.{0,20}\b(payment|account|database|records?|status)\b/i,
    /\bpayment\s+(is|was|has been)\s+(successful|received|completed|confirmed|pending|failed|not received|refunded)\b/i,
    /\b(your|the)\s+(payment|refund)\s+(status|history)\b/i,
    /\b(payment|bhugtan)\s+(ho gaya|ho gya|success|successful|pending|fail|failed)\b/i,
  ];
  return checks.some((re) => re.test(t));
}

function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u;
  } catch {
    return null;
  }
}

/** A URL is allowed only on the public site origin and at a known public route. */
export function isAllowedSiteUrl(raw: string, siteUrl: string, allowedPaths?: ReadonlySet<string>): boolean {
  const u = safeUrl(raw);
  if (!u) return false;
  const base = safeUrl(siteUrl);
  if (!base || u.origin !== base.origin) return false;
  if (!allowedPaths || allowedPaths.size === 0) return true;
  const p = u.pathname.replace(/\/+$/, '') || '/';
  return allowedPaths.has(p) || p === '/';
}

/** Removes off-site or unknown-path URLs from reply text; keeps only public site links. */
export function stripOffsiteUrls(text: string, siteUrl: string, allowedPaths?: ReadonlySet<string>): string {
  return text.replace(/https?:\/\/[^\s<>"'\)\]]+/gi, (match) => {
    const trailing = match.match(/[.,;:!?]+$/)?.[0] ?? '';
    const core = trailing ? match.slice(0, -trailing.length) : match;
    return isAllowedSiteUrl(core, siteUrl, allowedPaths) ? match : '';
  })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\(\s*\)/g, '')
    .trim();
}

/** Resolves a relative or absolute URL from a model reply; null when not an allowed public site URL. */
function resolveAllowedCtaUrl(raw: unknown, siteUrl: string, allowedPaths?: ReadonlySet<string>): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate) return null;
  if (candidate.startsWith('/')) candidate = `${siteUrl.replace(/\/+$/, '')}${candidate}`;
  return isAllowedSiteUrl(candidate, siteUrl, allowedPaths) ? candidate : null;
}

function validateCta(raw: unknown, siteUrl: string, allowedPaths?: ReadonlySet<string>): { text: string; url: string } | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as { text?: unknown; url?: unknown };
  const url = resolveAllowedCtaUrl(c.url, siteUrl, allowedPaths);
  if (!url) return undefined;
  const text = sanitizeWhatsAppText(typeof c.text === 'string' ? c.text : '', 20).replace(/\s+/g, ' ').trim() || 'Open website';
  return { text, url };
}

/**
 * Last look at a composed reply before it is sent.
 * Returns a replacement SmartMessage when anything was sanitized or blocked, otherwise undefined
 * (the reply goes out as composed). Never lets secret/admin leaks, off-site links, personal payment
 * status claims or credential requests through.
 */
export function reviewComposedReply(
  reply: SmartMessage,
  userText: string,
  ctx: GuardContext,
  allowedPaths?: ReadonlySet<string>,
): SmartMessage | undefined {
  const user = normalizeUserMessage(userText);
  const safeCtx: GuardContext = { siteUrl: ctx.siteUrl, phone: phoneOf(ctx) };
  const fallback = genericFallbackReply(safeCtx);

  // Build a text body, salvaging list rows / button titles if the model omitted message.text.
  let body = '';
  if (typeof reply.text === 'string' && reply.text.trim()) {
    body = sanitizeWhatsAppText(reply.text);
  } else if (reply.list && Array.isArray(reply.list.sections)) {
    const rows = reply.list.sections.flatMap((s) => (Array.isArray(s.rows) ? s.rows : []));
    if (rows.length) {
      body = sanitizeWhatsAppText(rows.map((r) => `- ${r.title}${r.description ? `: ${r.description}` : ''}`).join('\n'));
    }
  } else if (reply.buttons && Array.isArray(reply.buttons) && reply.buttons.length) {
    body = sanitizeWhatsAppText(reply.buttons.slice(0, 3).map((b) => b.title).join(' / '));
  } else if (reply.cta && typeof reply.cta.url === 'string') {
    body = 'Tap the button below for the Club T3 GYM website.';
  }
  if (!body.trim()) return { ...fallback };

  // Defense in depth: personal payment/account status queries must get the deterministic reply.
  if (isRefundQuery(user)) return { ...refundReply(safeCtx) };
  if (isPaymentOrAccountStatusQuery(user)) return { ...paymentStatusReply(safeCtx) };

  if (containsSecretLeak(body) || containsPublicAdminLeak(body)) return { ...fallback };
  if (detectPromptInjection(body).blocked && /(ignore|disregard|override).{0,25}(instructions|rules|prompt)/i.test(body)) return { ...fallback };
  if (isLowQualityReply(body)) return { ...fallback };

  if (asksForSensitiveInfo(body)) return { ...sensitiveReply(safeCtx) };
  if (claimsPersonalPaymentStatus(body)) return { ...paymentStatusReply(safeCtx) };
  if (isRefundQuery(user) || /\b(refund|money back|paisa wapas|paise wapas)\b/i.test(user)) {
    // The deterministic guard should already have answered; this is only a safety net.
    if (!/no\s+(refund\s+)?(percentage|timeline|fixed)|not\s+promis|no\s+.*promis|can(?:'|no)t\s+promise|approve/i.test(body) || /guarantee|pakka|100%|full refund/i.test(body)) {
      return { ...refundReply(safeCtx) };
    }
  }

  const stripped = stripOffsiteUrls(body, safeCtx.siteUrl, allowedPaths);
  if (!stripped.trim()) return { ...fallback };
  if (isLowQualityReply(stripped)) return { ...fallback };

  const cta = reply.cta ? validateCta(reply.cta, safeCtx.siteUrl, allowedPaths) : undefined;

  const cleaned: SmartMessage = { text: stripped };
  if (cta) cleaned.cta = cta;

  const onlyIfSame =
    typeof reply.text === 'string' &&
    reply.text === cleaned.text &&
    !reply.buttons &&
    !reply.list &&
    !reply.media &&
    !reply.header &&
    !reply.flow &&
    !reply.quoteId &&
    ((reply.cta && cta && reply.cta.text === cta.text && reply.cta.url === cta.url) || (!reply.cta && !cta));
  return onlyIfSame ? undefined : cleaned;
}
