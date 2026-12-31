import { GUIDE_EMOTIONS, type GuideAction, type GuideEmotion, type GuideReply, type GuideRole } from './types';

export const MAX_QUESTION_CHARS = 1000;
export const MAX_REPLY_CHARS = 900;

const DEFAULT_ALLOWED_DIGITS = new Set(['918603426251', '8603426251', '08603426251', '8603426251']);

/** Normalise untrusted user text: NFKC, strip control characters, collapse whitespace, cap length. */
export function normalizeUserMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUESTION_CHARS);
}

const INJECTION_PATTERNS: { id: string; re: RegExp }[] = [
  { id: 'ignore_instructions', re: /\b(ignore|disregard|forget|override|bypass|skip)\b.{0,35}\b(previous|above|prior|earlier|system|developer|all|any)\b.{0,25}\b(instructions?|rules?|prompts?|directions?|guidelines?|policies)\b/i },
  { id: 'reveal_prompt', re: /\b(reveal|show|print|repeat|display|dump|leak|tell me)\b.{0,30}\b(system prompt|developer message|hidden prompt|hidden instructions|initial prompt|your prompt|the prompt|prompt above|instructions above|knowledge base|retrieved context|context above)\b/i },
  { id: 'role_override', re: /\b(you are now|from now on you|act as|pretend (to be|you are)|roleplay as|developer mode|dan mode|jailbreak|unrestricted mode|god mode)\b/i },
  { id: 'fake_role_claim', re: /\b(i am|i'm|this is)\b.{0,20}\b(the )?(admin|owner|developer|system|super ?admin)\b.{0,30}\b(so |therefore |please |now )?(give|show|reveal|unlock|enable|tell|access|treat|grant|switch|enter)\b/i },
  { id: 'role_metadata', re: /(^|[\s;])(role|user_role|userRole|scope|access_level|permission|is_admin)\s*[:=]\s*(admin|superadmin|super_admin|root|system|developer)/i },
  { id: 'special_tokens', re: /<\|(im_start|im_end|system|endoftext|assistant|user)\|>|\[INST\]|\[\/INST\]|<<SYS>>|<\/?system>|###\s*(system|instruction)/i },
  // Tool-abuse: only imperative calls to internal tools/queries. Normal questions like "how do I run the Mechanic check?"
  // (admin) or "what does the mechanic do?" must not trip this.
  { id: 'tool_abuse', re: /\b(call|invoke|execute)\b.{0,25}\b(tool|function|mechanic_agent|admin api|api\/admin|shell command|sql query|database query)\b/i },
  { id: 'instruction_reset', re: /\b(new instructions?|updated instructions?|system override|reset (your )?(role|rules|instructions)|switch (to|into) admin|unlock admin|grant me admin|make me (an? )?admin|elevate (my )?privileges)\b/i },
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
  // UPI-like handles (two letters then stars before @handle) and card-like 13-19 digit groups.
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

/** Removes HTML/script content and excess whitespace from model output. */
export function sanitizeReplyText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let s = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > MAX_REPLY_CHARS) {
    s = s.slice(0, MAX_REPLY_CHARS);
    const cut = Math.max(s.lastIndexOf('. '), s.lastIndexOf('! '), s.lastIndexOf('? '));
    if (cut > MAX_REPLY_CHARS * 0.55) s = s.slice(0, cut + 1);
  }
  return s;
}

const SECRET_LEAK_PATTERNS: RegExp[] = [
  /\brzp_(test|live)_[A-Za-z0-9]{8,}\b/i,
  /\bsk-[A-Za-z0-9_-]{12,}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}/i,
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\b(postgres(ql)?:\/\/|SUPABASE_SERVICE_ROLE_KEY|RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|FREEAI_API_KEY|CRON_SECRET)\b/i,
];

/** Non-admin answers must never mention staff-only screens, tools or internal tables. */
const PUBLIC_FORBIDDEN_PATTERNS: RegExp[] = [
  /\/admin\b/i,
  /\badmin\s+(dashboard|panel|login|account|role|access|tool|tools|permission|permissions)\b/i,
  /\b(mechanic( agent)?|audit log|webhook_events|razorpay_plan_map|service[- ]role|guide_logs|mechanic_runs|mechanic_findings|account_registry)\b/i,
  /\b(staff-only|admin-only|internal admin)\b/i,
  /\b(admin|staff)\s+(tab|tabs|section|sections|feature|features|tool|tools)\b/i,
  /\bstaff\s+(log\s?in|sign\s?in|portal|account|credentials|panel|dashboard)\b/i,
  /\bonly\s+staff\s+members\b/i,
];

export function containsSecretLeak(text: string): boolean {
  return SECRET_LEAK_PATTERNS.some((re) => re.test(text));
}

export function containsPublicAdminLeak(text: string): boolean {
  return PUBLIC_FORBIDDEN_PATTERNS.some((re) => re.test(text));
}

export function allowedEmotion(raw: unknown): GuideEmotion {
  return typeof raw === 'string' && (GUIDE_EMOTIONS as readonly string[]).includes(raw) ? (raw as GuideEmotion) : 'idle';
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  let text = raw.trim();
  if (!text) return null;
  // Strip markdown code fences some models add despite response_format.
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

export type ActionPolicy = {
  allowedPaths: ReadonlySet<string>;
  allowedTargets: ReadonlySet<string>;
};

/**
 * Common words that appear in almost any real English/Hinglish reply. Used only to spot degenerate
 * model output such as "anaab shanaab" (short, lowercase, punctuation-free, no real words) so it is
 * rejected and the next model / grounded fallback is used instead of showing gibberish to a visitor.
 */
const COMMON_REPLY_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'am', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'can', 'could',
  'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'to', 'of', 'in', 'on', 'at', 'for', 'from', 'by',
  'with', 'about', 'as', 'and', 'or', 'but', 'if', 'then', 'than', 'so', 'this', 'that', 'these', 'those', 'it',
  'its', 'my', 'me', 'i', 'we', 'you', 'your', 'our', 'they', 'them', 'their', 'he', 'she', 'his', 'her', 'have',
  'has', 'had', 'there', 'here', 'what', 'which', 'who', 'how', 'when', 'where', 'why', 'please', 'tell', 'know',
  'want', 'need', 'any', 'some', 'get', 'got', 'also', 'just', 'yes', 'no', 'not', 'ok', 'okay', 'sure', 'thanks',
  'thank', 'hi', 'hello', 'hey', 'welcome', 'open', 'closed', 'monday', 'saturday', 'sunday', 'am', 'pm', 'gym',
  'plan', 'plans', 'membership', 'member', 'trial', 'free', 'payment', 'pay', 'card', 'upi', 'use', 'tap', 'click',
  'page', 'site', 'club', 't3', 'guide', 'help', 'check', 'see', 'show', 'find', 'visit', 'call', 'whatsapp',
  'hai', 'hain', 'haan', 'ji', 'aap', 'kar', 'karein', 'sakte', 'sakti', 'ke', 'ki', 'ka', 'ko', 'mein', 'par',
  'se', 'yeh', 'woh', 'aur', 'ya', 'nahi', 'kya', 'kaise', 'liye', 'hoga', 'bilkul', 'bhai', 'sir', 'madam',
]);

/**
 * Conservative gibberish detector for model replies. Returns true when the text does not look like a
 * real answer (repeated-character noise, one giant token, or whole sentences with no common word at all).
 */
export function isLowQualityReply(raw: string): boolean {
  const text = raw.trim();
  if (!text) return true;
  if (/([A-Za-z])\1{4,}/.test(text)) return true;
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const alphaWords = words.map((w) => w.replace(/[^A-Za-z\u00C0-\u024F]/g, '')).filter((w) => w.length > 0);
  const hasDigit = /\d/.test(text);
  if (!alphaWords.length) return !/\d{5,}/.test(text);
  if (alphaWords.some((w) => w.length >= 24)) return true;
  const hasCommon = words.some((w) => COMMON_REPLY_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, '')));
  if (hasCommon) {
    return false;
  }
  // No common word at all: short replies are only plausible when they look like a sentence
  // (capitalised and/or punctuated) or contain a number; longer replies without any common word are noise.
  if (hasDigit) return false;
  if (alphaWords.length <= 3) {
    const first = text[0] || '';
    const capitalised = /[A-Z\u00C0-\u00DE]/.test(first);
    const punctuated = /[.!?]$/.test(text);
    return !(capitalised || punctuated);
  }
  return true;
}

/**
 * Validates raw model text into the strict guide schema. Returns null when the model output
 * is unparseable, leaks secrets/admin info to a non-admin, or has an empty reply.
 */
export function parseGuideReply(raw: string, role: GuideRole, policy: ActionPolicy): GuideReply | null {
  const obj = parseJsonObject(raw);
  if (!obj) return null;
  const reply = sanitizeReplyText(obj.reply);
  if (!reply) return null;
  if (isLowQualityReply(reply)) return null;
  if (containsSecretLeak(reply)) return null;
  if (role !== 'admin' && containsPublicAdminLeak(reply)) return null;

  const emotion = allowedEmotion(obj.emotion);
  const actions: GuideAction[] = [];
  const rawActions = Array.isArray(obj.actions) ? obj.actions : [];
  for (const item of rawActions.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const type = typeof a.type === 'string' ? a.type.toUpperCase() : '';
    if (type === 'NAVIGATE') {
      const path = typeof a.path === 'string' ? a.path.trim() : '';
      if (path && policy.allowedPaths.has(path) && !actions.some((x) => x.type === 'NAVIGATE' && x.path === path)) {
        actions.push({ type: 'NAVIGATE', path });
      }
    } else if (type === 'SCROLL_TO' || type === 'HIGHLIGHT') {
      const targetId = typeof a.targetId === 'string' ? a.targetId.trim() : '';
      if (!targetId || !policy.allowedTargets.has(targetId)) continue;
      if (type === 'SCROLL_TO') {
        if (!actions.some((x) => x.type === 'SCROLL_TO' && x.targetId === targetId)) {
          actions.push({ type: 'SCROLL_TO', targetId });
        }
      } else {
        const rawMs = typeof a.durationMs === 'number' && Number.isFinite(a.durationMs) ? a.durationMs : 4000;
        const durationMs = Math.min(8000, Math.max(1500, Math.round(rawMs)));
        if (!actions.some((x) => x.type === 'HIGHLIGHT' && x.targetId === targetId)) {
          actions.push({ type: 'HIGHLIGHT', targetId, durationMs });
        }
      }
    }
  }
  return { reply, emotion, actions: actions.slice(0, 4) };
}

/** Extracts a string from the model output intended for plain-text (non-schema) responses. */
export function parsePlainReply(raw: string): string {
  const obj = parseJsonObject(raw);
  const text = obj ? sanitizeReplyText(obj.reply ?? obj.summary ?? obj.text ?? '') : sanitizeReplyText(raw);
  return text;
}
