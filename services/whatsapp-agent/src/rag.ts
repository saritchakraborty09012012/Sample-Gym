import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { createKnowledge, createKnowledgeRag, type Knowledge } from '@wappy_ai/harness';
import { DEFAULT_SITE_URL } from './config.ts';
import { KNOWLEDGE_MD_PATH } from './knowledge-data.ts';
import { normalizeUserMessage } from './security.ts';

/**
 * RAG over the public Club T3 GYM website knowledge, using the Wappy SDK's LibSQL Knowledge store
 * (BM25 lexical recall, no embedding model download) and `createKnowledgeRag`.
 *
 * The synced markdown is ingested as one source; Hinglish/English query terms are expanded before
 * recall so questions like "gym kitne baje khulta hai?" still match the English knowledge chunks.
 */

export const SITE_KNOWLEDGE_SOURCE_ID = 'club-t3-site';
export const SITE_KNOWLEDGE_TOP_K = 4;

/** Ensures a local LibSQL file URL's parent directory exists (the @libsql/client does not create it). */
export function ensureLibsqlDir(url: string): void {
  if (!url.startsWith('file:')) return;
  let filePath = url.slice('file:'.length).split('?')[0];
  try {
    filePath = decodeURIComponent(filePath);
  } catch {
    // keep raw path when it is not valid percent-encoding
  }
  if (/^\/[A-Za-z]:[\\/]/.test(filePath)) filePath = filePath.slice(1);
  if (!filePath || filePath === ':memory:') return;
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
}

export function createLibsqlClient(dbUrl: string): Client {
  ensureLibsqlDir(dbUrl);
  return createClient({ url: dbUrl });
}

const EXPANSIONS: { re: RegExp; terms: string[] }[] = [
  {
    re: /\b(price|prices|pricing|cost|costs|fee|fees|charge|charges|rate|rates|how\s+much|kitne\s+(ka|ki|ke)|kitna|kimat|keemat|daam|package|packages|membership|plans?)\b/i,
    terms: ['membership', 'plan', 'price', 'prices', 'cost', 'fees', 'ignite', 'momentum', 'elite', '1499', '3999', '11999', 'month', 'months'],
  },
  {
    re: /\b(timings?|time|hours|open|opens|opening|close|closes|closed|closing|sunday|monday|saturday|holiday|holidays|kab|baje|khulta|khulti|khula|khuli|band|chalu|raviwar|itwar)\b/i,
    terms: ['timings', 'hours', 'open', 'closed', 'sunday', 'monday', 'saturday', 'holiday', '6:00', '9:30'],
  },
  {
    re: /\b(location|located|address|where|kaha|kahan|kidhar|pata|reach|direction|directions|map|landmark|plus\s?code|shree\s+mansion|kisna|bokaro|sector|floor|building)\b/i,
    terms: ['location', 'address', 'Shree', 'Mansion', 'Kisna', 'Jewellers', 'Sector', 'Bokaro', 'plus', 'code', 'M49R', '8W', 'floor'],
  },
  {
    re: /\b(trial|trials|demo|try|muft|free\s+session|book)\b/i,
    terms: ['trial', 'free', 'request', 'book', 'slot', 'availability', 'confirmed'],
  },
  {
    re: /\b(payment|payments|pay|paying|paid|upi|card|cards|net\s?banking|netbanking|checkout|auto-?pay|autopay|recurring|mandate|subscription|receipt|paisa|paise|bhugtan)\b/i,
    terms: ['payment', 'online', 'checkout', 'UPI', 'card', 'net', 'banking', 'secure', 'hosted', 'window', 'auto-pay', 'receipt', 'Razorpay', 'verified'],
  },
  {
    re: /\b(account|login|log\s?in|sign\s?in|signin|sign\s?up|signup|register|password|forgot|member)\b/i,
    terms: ['member', 'account', 'login', 'password', 'email', 'sign', 'gym', 'added', 'registry'],
  },
  {
    re: /\b(trainer|trainers|coach|coaches|coaching|personal\s+training|personal\s+trainer|pt|yoga)\b/i,
    terms: ['trainer', 'trainers', 'coach', 'personal', 'training', 'yoga', 'enquiry', 'profiles'],
  },
  {
    re: /\b(program|programs|programme|programmes|strength|cardio|functional|turf|studio|zones?|equipment|machines?|weights?|dumbbells?|treadmill|facilities|facility|amenities|ac|air\s?conditioned|air-conditioned|unisex|ladies|women|girl|girls|yoga|workout|beginner)\b/i,
    terms: ['strength', 'cardio', 'functional', 'turf', 'studio', 'floor', 'unisex', 'air-conditioned', 'gym', 'facilities', 'equipment', 'zones', 'programs'],
  },
  {
    re: /\b(parking|locker|lockers|shower|showers|changing\s+room)\b/i,
    terms: ['parking', 'locker', 'shower', 'available', 'confirmed'],
  },
  {
    re: /\b(refund|refunds|refundable|cancel|cancellation|money\s?back|paisa\s?wapas|paise\s?wapas)\b/i,
    terms: ['refund', 'cancellation', 'policy', 'payment', 'payment reference', 'published'],
  },
  {
    re: /\b(contact|phone|number|mobile|call|whatsapp|instagram|insta|email|enquiry|inquiry|callback)\b/i,
    terms: ['contact', 'phone', 'WhatsApp', 'Instagram', '086034', '26251', 'form', 'enquiry'],
  },
  {
    re: /\b(3d|3-d|journey|virtual\s+tour|gallery|photos?|pictures?|images?|inside)\b/i,
    terms: ['3D', 'journey', 'gallery', 'visuals', 'Home', 'reconstruction', 'walkthrough'],
  },
  {
    re: /\b(updates?|notices?|announcements?|news|holiday)\b/i,
    terms: ['updates', 'announcements', 'notices', 'schedule'],
  },
  {
    re: /\b(privacy|terms|policy|policies|rules|data)\b/i,
    terms: ['Privacy', 'Terms', 'policy', 'data', 'payment', 'safety'],
  },
];

/** Expands a Hinglish/English customer query with English domain terms before BM25 recall. */
export function expandQuery(raw: string): string {
  const text = normalizeUserMessage(raw);
  if (!text) return '';
  const extra: string[] = [];
  for (const e of EXPANSIONS) {
    if (e.re.test(text)) {
      for (const term of e.terms) if (!extra.includes(term)) extra.push(term);
    }
  }
  return extra.length ? `${text} ${extra.join(' ')}` : text;
}

export interface SiteRag {
  knowledge: Knowledge;
  ingest(): Promise<number>;
  retrieve(input: { contactId: string; query: string }): Promise<string[]>;
}

export async function createSiteRag(opts: { knowledgeClient: Client; siteUrl?: string; topK?: number }): Promise<SiteRag> {
  const siteUrl = (opts.siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const knowledge = createKnowledge({ client: opts.knowledgeClient });
  const baseRag = createKnowledgeRag({ knowledge, topK: opts.topK ?? SITE_KNOWLEDGE_TOP_K, scoreFloor: 0 });

  async function ingest(): Promise<number> {
    let text = fs.readFileSync(KNOWLEDGE_MD_PATH, 'utf8');
    if (siteUrl !== DEFAULT_SITE_URL) text = text.split(DEFAULT_SITE_URL).join(siteUrl);
    return knowledge.ingest(SITE_KNOWLEDGE_SOURCE_ID, text, { maxChunkChars: 700, overlapChars: 80 });
  }

  return {
    knowledge,
    ingest,
    async retrieve(input) {
      const expanded = expandQuery(input.query);
      if (!expanded) return [];
      const snippets = await baseRag({ contactId: input.contactId, query: expanded });
      return snippets.map((s) => s.trim()).filter(Boolean);
    },
  };
}
