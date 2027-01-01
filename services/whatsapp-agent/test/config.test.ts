import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREEAI_BASE_URL,
  DEFAULT_MODEL_CHAIN,
  DEFAULT_SITE_URL,
  FREEAI_ENV_NAMES,
  WHATSAPP_ENV_NAMES,
  isWhatsAppConfigured,
  missingEnvNames,
  modelChainFromEnv,
  normalizeSiteUrl,
  readConfig,
} from '../src/config.ts';

describe('config', () => {
  it('defaults to the live site, local port and bundled model chain without any env', () => {
    const cfg = readConfig({} as NodeJS.ProcessEnv);
    expect(cfg.siteUrl).toBe(DEFAULT_SITE_URL);
    expect(cfg.siteUrl).toBe('https://club-t3-gym.vercel.app');
    expect(cfg.port).toBe(8787);
    expect(cfg.host).toBe('0.0.0.0');
    expect(cfg.webhookPath).toBe('/webhook');
    expect(cfg.freeAiBaseUrl).toBe(DEFAULT_FREEAI_BASE_URL);
    expect(cfg.modelChain).toEqual(DEFAULT_MODEL_CHAIN);
    expect(cfg.modelChain[0]).toBe('cheaperinference/beam-contributor');
    expect(cfg.maxOutputTokens).toBe(900);
    expect(cfg.totalModelBudgetMs).toBe(14000);
    // WhatsApp credentials stay empty until the owner adds them.
    expect(cfg.phoneNumberId).toBe('');
    expect(cfg.accessToken).toBe('');
    expect(cfg.verifyToken).toBe('');
    expect(cfg.appSecret).toBe('');
  });

  it('keeps local LibSQL state under services/whatsapp-agent/.wappy by default', () => {
    const cfg = readConfig({} as NodeJS.ProcessEnv);
    expect(cfg.dataDir.replace(/\\/g, '/')).toMatch(/services\/whatsapp-agent\/\.wappy$/);
    expect(cfg.memoryDbUrl).toMatch(/^file:.*\/\.wappy\/memory\.db$/);
    expect(cfg.sessionProfileDbUrl).toMatch(/^file:.*\/\.wappy\/session-profile\.db$/);
    expect(cfg.knowledgeDbUrl).toMatch(/^file:.*\/\.wappy\/knowledge\.db$/);
  });

  it('honours explicit env overrides', () => {
    const cfg = readConfig({
      WHATSAPP_SITE_URL: 'http://localhost:3000/',
      WHATSAPP_AGENT_PORT: '9001',
      WHATSAPP_AGENT_HOST: '127.0.0.1',
      WHATSAPP_WEBHOOK_PATH: '/hooks/whatsapp',
      MEMORY_DB_URL: ':memory:',
      KNOWLEDGE_DB_URL: 'file:/tmp/k.db',
      FREEAI_API_KEY: 'not-a-real-key',
      FREEAI_API_BASE_URL: 'https://example.invalid/v1/',
      FREEAI_WHATSAPP_MAX_TOKENS: '777',
      FREEAI_WHATSAPP_TIMEOUT_MS: '9000',
      WHATSAPP_PHONE_NUMBER_ID: '123',
      WHATSAPP_ACCESS_TOKEN: 'tok',
      WHATSAPP_VERIFY_TOKEN: 'verify',
      WHATSAPP_APP_SECRET: 'secret',
    } as NodeJS.ProcessEnv);
    expect(cfg.siteUrl).toBe('http://localhost:3000');
    expect(cfg.port).toBe(9001);
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.webhookPath).toBe('/hooks/whatsapp');
    expect(cfg.memoryDbUrl).toBe(':memory:');
    expect(cfg.knowledgeDbUrl).toBe('file:/tmp/k.db');
    expect(cfg.freeAiBaseUrl).toBe('https://example.invalid/v1');
    expect(cfg.maxOutputTokens).toBe(777);
    expect(cfg.totalModelBudgetMs).toBe(9000);
    expect(isWhatsAppConfigured({
      WHATSAPP_PHONE_NUMBER_ID: '123',
      WHATSAPP_ACCESS_TOKEN: 'tok',
      WHATSAPP_VERIFY_TOKEN: 'verify',
      WHATSAPP_APP_SECRET: 'secret',
    } as NodeJS.ProcessEnv)).toBe(true);
  });

  it('normalizes the site URL safely', () => {
    expect(normalizeSiteUrl(undefined)).toBe(DEFAULT_SITE_URL);
    expect(normalizeSiteUrl('')).toBe(DEFAULT_SITE_URL);
    expect(normalizeSiteUrl('club-t3-gym.vercel.app')).toBe(DEFAULT_SITE_URL);
    expect(normalizeSiteUrl('https://club-t3-gym.vercel.app/')).toBe('https://club-t3-gym.vercel.app');
    expect(normalizeSiteUrl('http://localhost:3000///')).toBe('http://localhost:3000');
  });

  it('builds the model chain from defaults, FREEAI_MODEL and FREEAI_WHATSAPP_MODELS', () => {
    expect(modelChainFromEnv({} as NodeJS.ProcessEnv)).toEqual(DEFAULT_MODEL_CHAIN);
    expect(modelChainFromEnv({ FREEAI_MODEL: 'auto/coding:free' } as NodeJS.ProcessEnv)).toEqual([
      ...DEFAULT_MODEL_CHAIN,
      'auto/coding:free',
    ]);
    // No duplicate when FREEAI_MODEL is already in the list.
    expect(modelChainFromEnv({ FREEAI_MODEL: 'auto/chat:free' } as NodeJS.ProcessEnv)).toEqual(DEFAULT_MODEL_CHAIN);
    // Explicit override replaces the default chain but keeps FREEAI_MODEL appended.
    expect(
      modelChainFromEnv({ FREEAI_WHATSAPP_MODELS: 'a/one, b/two ,a/one', FREEAI_MODEL: 'c/three' } as NodeJS.ProcessEnv),
    ).toEqual(['a/one', 'b/two', 'c/three']);
  });

  it('reports missing env NAMES only, never values', () => {
    expect(missingEnvNames({} as NodeJS.ProcessEnv)).toEqual([...FREEAI_ENV_NAMES, ...WHATSAPP_ENV_NAMES]);
    expect(missingEnvNames({ WHATSAPP_PHONE_NUMBER_ID: 'x', WHATSAPP_ACCESS_TOKEN: '  ' } as NodeJS.ProcessEnv)).toEqual([
      'FREEAI_API_KEY',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
    ]);
    const all = {
      FREEAI_API_KEY: 'k',
      WHATSAPP_PHONE_NUMBER_ID: 'p',
      WHATSAPP_ACCESS_TOKEN: 't',
      WHATSAPP_VERIFY_TOKEN: 'v',
      WHATSAPP_APP_SECRET: 's',
    } as NodeJS.ProcessEnv;
    expect(missingEnvNames(all)).toEqual([]);
    expect(isWhatsAppConfigured({} as NodeJS.ProcessEnv)).toBe(false);
  });
});
