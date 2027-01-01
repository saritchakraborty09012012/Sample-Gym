import fs from 'node:fs';
import path from 'node:path';
import { SERVICE_ROOT } from './config.ts';

/**
 * Typed loader for the synced public knowledge. The JSON is a copy of the site's
 * `lib/guide/data/public-site-knowledge.json` (single source of truth), refreshed by
 * `npm run whatsapp:sync`. It contains only public website facts - no staff, admin,
 * member or payment records.
 */

export interface KnowledgeSite {
  name: string;
  branch: string;
  tagline: string;
  address: string;
  landmark: string;
  plusCode: string;
  hours: string;
  phone: string;
  phoneInternational: string;
  whatsapp: string;
  instagram: string;
  category: string;
  opened: string;
}

export interface KnowledgePage {
  id: string;
  path: string;
  title: string;
  summary: string;
  details?: string;
  keywords?: string[];
  targets?: string[];
}

export interface KnowledgeFeature {
  id: string;
  title: string;
  summary: string;
  details?: string;
  keywords?: string[];
  path: string;
  target?: string;
}

export interface KnowledgePlan {
  id: string;
  name: string;
  price_inr: number;
  duration_months: number;
  summary: string;
  keywords?: string[];
  path: string;
  target?: string;
}

export interface KnowledgeFaq {
  id: string;
  q: string;
  a: string;
  keywords?: string[];
  path: string;
  target?: string;
}

export interface KnowledgePolicy {
  id: string;
  title: string;
  summary: string;
  details?: string;
  keywords?: string[];
  path?: string;
  target?: string;
}

export interface PublicSiteKnowledge {
  version: string;
  scope?: string;
  site: KnowledgeSite;
  suggestions?: string[];
  memberSuggestions?: string[];
  paths: string[];
  targets?: Record<string, { path: string; label: string }>;
  pages: KnowledgePage[];
  features: KnowledgeFeature[];
  plans: KnowledgePlan[];
  faqs: KnowledgeFaq[];
  policies: KnowledgePolicy[];
}

export const KNOWLEDGE_JSON_PATH = path.join(SERVICE_ROOT, 'knowledge', 'public-site-knowledge.json');
export const KNOWLEDGE_MD_PATH = path.join(SERVICE_ROOT, 'knowledge', 'site-knowledge.md');

let cached: PublicSiteKnowledge | null = null;

export function loadKnowledgeData(): PublicSiteKnowledge {
  if (!cached) {
    const raw = fs.readFileSync(KNOWLEDGE_JSON_PATH, 'utf8');
    cached = JSON.parse(raw) as PublicSiteKnowledge;
  }
  return cached;
}

export function siteUrlFor(base: string, routePath: string): string {
  const origin = base.replace(/\/+$/, '');
  if (!routePath || routePath === '/') return `${origin}/`;
  return `${origin}${routePath.startsWith('/') ? routePath : `/${routePath}`}`;
}

export function formatRs(amount: number): string {
  return `Rs ${amount.toLocaleString('en-IN')}`;
}

export function planDuration(months: number): string {
  return `${months} ${months === 1 ? 'month' : 'months'}`;
}

export function findFaq(data: PublicSiteKnowledge, idOrNeedle: string): KnowledgeFaq | undefined {
  const needle = idOrNeedle.toLowerCase();
  return data.faqs.find((f) => f.id.toLowerCase() === needle || f.q.toLowerCase().includes(needle));
}

export function findFeature(data: PublicSiteKnowledge, id: string): KnowledgeFeature | undefined {
  return data.features.find((f) => f.id === id);
}

export function findPolicy(data: PublicSiteKnowledge, idOrNeedle: string): KnowledgePolicy | undefined {
  const needle = idOrNeedle.toLowerCase();
  return data.policies.find((p) => p.id.toLowerCase() === needle || p.title.toLowerCase().includes(needle) || p.id.toLowerCase().includes(needle));
}

/** Public route set used to validate links in replies and tool outputs. */
export function allowedPublicPaths(data: PublicSiteKnowledge): Set<string> {
  const paths = new Set<string>(['/']);
  for (const p of data.paths || []) paths.add(p === '/' ? '/' : p.replace(/\/+$/, ''));
  for (const p of data.pages || []) paths.add(p.path === '/' ? '/' : p.path.replace(/\/+$/, ''));
  return paths;
}
