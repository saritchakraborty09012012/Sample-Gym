import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

export const SERVICE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(SERVICE_ROOT, '..', '..');
export const DEFAULT_SITE_URL = 'https://club-t3-gym.vercel.app';
export const DEFAULT_FREEAI_BASE_URL = 'https://www.freeai.com/api/v1';

/** Same fast free models the site's T3 Guide uses first; auto/* models only as a last resort. */
export const DEFAULT_MODEL_CHAIN = ['cheaperinference/beam-contributor', 'cheaperinference/flint-v1.1', 'auto/chat:free'];

export const WHATSAPP_ENV_NAMES = [
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_APP_SECRET',
] as const;

export const FREEAI_ENV_NAMES = ['FREEAI_API_KEY'] as const;

let envLoaded = false;

/**
 * Loads local env files without overriding real environment variables.
 * Precedence: process env > services/whatsapp-agent/.env > repo .env.local > repo .env.
 * The site's existing FREEAI_API_KEY in the repo .env.local is reused; WhatsApp credentials
 * stay optional until the owner adds them to services/whatsapp-agent/.env (never committed).
 */
export function loadEnvFiles(): void {
  if (envLoaded) return;
  envLoaded = true;
  loadDotenv({
    path: [path.join(SERVICE_ROOT, '.env'), path.join(REPO_ROOT, '.env.local'), path.join(REPO_ROOT, '.env')],
    override: false,
    quiet: true,
  });
}

export function normalizeSiteUrl(raw: string | undefined): string {
  const value = (raw || '').trim();
  if (!value) return DEFAULT_SITE_URL;
  if (!/^https?:\/\//i.test(value)) return DEFAULT_SITE_URL;
  return value.replace(/\/+$/, '');
}

function toFileUrl(filePath: string): string {
  return `file:${filePath.replace(/\\/g, '/')}`;
}

export function modelChainFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const chain: string[] = [];
  const add = (raw: string | undefined) => {
    const v = (raw || '').trim();
    if (v && !chain.includes(v)) chain.push(v);
  };
  const override = env.FREEAI_WHATSAPP_MODELS;
  if (override) {
    for (const m of override.split(',')) add(m);
  } else {
    for (const m of DEFAULT_MODEL_CHAIN) add(m);
  }
  add(env.FREEAI_MODEL);
  return chain.length ? chain : [...DEFAULT_MODEL_CHAIN];
}

export interface WhatsAppAgentConfig {
  siteUrl: string;
  webhookPath: string;
  port: number;
  host: string;
  dataDir: string;
  memoryDbUrl: string;
  sessionProfileDbUrl: string;
  knowledgeDbUrl: string;
  freeAiApiKey: string;
  freeAiBaseUrl: string;
  modelChain: string[];
  maxOutputTokens: number;
  totalModelBudgetMs: number;
  phoneNumberId: string;
  accessToken: string;
  verifyToken: string;
  appSecret: string;
  graphApiBaseUrl: string;
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): WhatsAppAgentConfig {
  const dataDir = path.join(SERVICE_ROOT, '.wappy');
  return {
    siteUrl: normalizeSiteUrl(env.WHATSAPP_SITE_URL),
    webhookPath: env.WHATSAPP_WEBHOOK_PATH?.trim() || '/webhook',
    port: positiveInt(env.WHATSAPP_AGENT_PORT ?? env.PORT, 8787),
    host: env.WHATSAPP_AGENT_HOST?.trim() || '0.0.0.0',
    dataDir,
    memoryDbUrl: env.MEMORY_DB_URL?.trim() || toFileUrl(path.join(dataDir, 'memory.db')),
    sessionProfileDbUrl: env.SESSION_PROFILE_DB_URL?.trim() || toFileUrl(path.join(dataDir, 'session-profile.db')),
    knowledgeDbUrl: env.KNOWLEDGE_DB_URL?.trim() || toFileUrl(path.join(dataDir, 'knowledge.db')),
    freeAiApiKey: (env.FREEAI_API_KEY || '').trim(),
    freeAiBaseUrl: (env.FREEAI_API_BASE_URL || DEFAULT_FREEAI_BASE_URL).replace(/\/+$/, ''),
    modelChain: modelChainFromEnv(env),
    maxOutputTokens: positiveInt(env.FREEAI_WHATSAPP_MAX_TOKENS, 900),
    totalModelBudgetMs: positiveInt(env.FREEAI_WHATSAPP_TIMEOUT_MS, 14000),
    phoneNumberId: (env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    accessToken: (env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    verifyToken: (env.WHATSAPP_VERIFY_TOKEN || '').trim(),
    appSecret: (env.WHATSAPP_APP_SECRET || '').trim(),
    graphApiBaseUrl: (env.WHATSAPP_GRAPH_API_BASE_URL || '').trim(),
  };
}

/** Names only - never values. Used by `npm start` preflight and docs. */
export function missingEnvNames(env: NodeJS.ProcessEnv = process.env): string[] {
  const missing: string[] = [];
  for (const name of FREEAI_ENV_NAMES) if (!(env[name] || '').trim()) missing.push(name);
  for (const name of WHATSAPP_ENV_NAMES) if (!(env[name] || '').trim()) missing.push(name);
  return missing;
}

export function isWhatsAppConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return WHATSAPP_ENV_NAMES.every((name) => Boolean((env[name] || '').trim()));
}
