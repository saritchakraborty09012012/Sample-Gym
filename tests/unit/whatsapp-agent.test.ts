import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Static invariants for the standalone WhatsApp AI support agent (D-052).
 * These guard the boundaries: public-only knowledge, no payment/member DB access, no real secrets,
 * blank WhatsApp credentials until the owner adds them, and the root wiring/docs staying in sync.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVICE = path.join(ROOT, 'services', 'whatsapp-agent');
const SRC = path.join(SERVICE, 'src');

function read(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

function walk(dir: string, skip: (relPath: string, name: string) => boolean = () => false): { abs: string; rel: string }[] {
  const out: { abs: string; rel: string }[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    if (skip(rel, entry.name)) continue;
    if (entry.isDirectory()) out.push(...walk(abs, skip));
    else out.push({ abs, rel });
  }
  return out;
}

function srcFiles(): { abs: string; rel: string; text: string }[] {
  return walk(SRC).map((f) => ({ ...f, text: read(f.abs) }));
}

describe('WhatsApp agent knowledge sync', () => {
  it('bundles a copy of the public site knowledge that deep-equals the single source of truth', () => {
    const source = JSON.parse(read(path.join(ROOT, 'lib', 'guide', 'data', 'public-site-knowledge.json')));
    const bundled = JSON.parse(read(path.join(SERVICE, 'knowledge', 'public-site-knowledge.json')));
    expect(bundled).toEqual(source);
  });

  it('site-knowledge.md carries the key public facts and no admin/internal content', () => {
    const md = read(path.join(SERVICE, 'knowledge', 'site-knowledge.md'));
    for (const fact of [
      'Rs 1,499 for 1 month',
      'Rs 3,999 for 3 months',
      'Rs 11,999 for 12 months',
      'Monday to Saturday, 6:00 AM to 9:30 PM',
      'closed on Sunday',
      'Shree Mansion',
      'Sector 4, Bokaro Steel City',
      'Above Kisna Jewellers',
      'M49R+8W',
      '086034 26251',
      '@clubt3gym.sec4',
      'https://club-t3-gym.vercel.app/membership',
      'https://club-t3-gym.vercel.app/trial',
      'https://club-t3-gym.vercel.app/refunds',
      'log in to see',
    ]) {
      expect(md, fact).toContain(fact);
    }
    // Regenerated cleanly: no doubled punctuation from the previous sync.
    expect(md).not.toContain('Thrive..');
    expect(md).not.toMatch(/Closed on Sunday\.\s+Monday to Saturday, 6:00 AM/);
    expect(md).not.toMatch(/\/admin\b|RAZORPAY_KEY_SECRET|SUPABASE_SERVICE_ROLE|FREEAI_API_KEY/i);
  });

  it('sync script exists and supports the root whatsapp:sync command', () => {
    const script = read(path.join(ROOT, 'scripts', 'sync-whatsapp-knowledge.mjs'));
    expect(script).toContain('public-site-knowledge.json');
    expect(script).toContain('site-knowledge.md');
  });
});

describe('WhatsApp agent security walls in source', () => {
  it('no payment/member database client, ORM or gateway SDK is imported anywhere in the service', () => {
    // Literal names may appear in the leak-detection regexes (security.ts) - what must never appear
    // is an actual client import, env read, connection string or SQL against payment/member tables.
    const forbidden = [
      /@supabase\//,
      /supabase-js/,
      /from\s+['"]razorpay['"]/,
      /require\(\s*['"]razorpay['"]\s*\)/,
      /from\s+['"]postgres['"]/,
      /require\(\s*['"]postgres['"]\s*\)/,
      /from\s+['"]pg['"]/,
      /postgres(?:ql)?:\/\//,
      /process\.env\.(?:SUPABASE|RAZORPAY|DATABASE_URL|DIRECT_DATABASE_URL)/,
      /import\.meta\.env\.(?:SUPABASE|RAZORPAY|DATABASE_URL|DIRECT_DATABASE_URL)/,
      /(?:select|insert|update|delete)\s+[^;\n]{0,50}\b(?:payments|razorpay_plan_map|account_registry)\b/i,
      /createClient\(\s*\{\s*url:\s*process\.env\.DATABASE_URL/,
    ];
    for (const file of srcFiles()) {
      for (const re of forbidden) expect(re.test(file.text), `${file.rel} matched ${re}`).toBe(false);
    }
  });

  it('service dependencies contain only the Wappy SDK, LibSQL, env and validation packages', () => {
    const pkg = JSON.parse(read(path.join(SERVICE, 'package.json')));
    const deps = Object.keys(pkg.dependencies ?? {}).sort();
    expect(deps).toEqual(
      ['@libsql/client', '@wappy_ai/core', '@wappy_ai/harness', '@wappy_ai/whatsapp', 'dotenv', 'zod'].sort(),
    );
    for (const dep of deps) expect(dep).not.toMatch(/supabase|razorpay|postgres|^pg$/);
  });

  it('registers only read-only, no-confirmation support tools (no payment-status or member-lookup tool)', () => {
    const tools = read(path.join(SRC, 'tools.ts'));
    const names = [...tools.matchAll(/name:\s*'([a-z_]+)'/g)].map((m) => m[1]);
    expect(names).toEqual([
      'get_membership_plans',
      'get_gym_timings',
      'get_location',
      'get_free_trial_info',
      'get_contact_info',
      'get_payment_help',
      'get_member_account_help',
      'get_facilities_and_programs',
      'get_trainer_info',
      'get_site_page_link',
      'get_policy_info',
    ]);
    expect(names.some((n) => /status|payment_history|member_record|admin/i.test(n))).toBe(false);
    // Count property lines only (the file's doc comment mentions `readOnly: true`, `confirmBefore: false`).
    expect((tools.match(/\breadOnly:\s*true\s*,/g) ?? []).length).toBe(names.length);
    expect((tools.match(/\bconfirmBefore:\s*false\s*,/g) ?? []).length).toBe(names.length);
    expect(tools).not.toMatch(/\breadOnly:\s*false\b|\bconfirmBefore:\s*true\b/);
  });

  it('keeps the deterministic payment/refund/secret guards and the exact "log in to see" phrase', () => {
    const security = read(path.join(SRC, 'security.ts'));
    expect(security).toContain("export const PAYMENT_LOGIN_PHRASE = 'log in to see'");
    expect(security).toContain('log in to see');
    expect(security).toContain('No refund percentage or timeline is promised');
    expect(security).toContain('never share OTP');
    expect(security).toContain('detectPromptInjection');
    expect(security).toContain('containsSecretLeak');
    expect(security).toContain('containsPublicAdminLeak');
    expect(security).toContain('asksForSensitiveInfo');
    expect(security).toContain('claimsPersonalPaymentStatus');
    const skill = read(path.join(SRC, 'guards.ts'));
    expect(skill).toContain('runInboundGuard');
    expect(skill).not.toMatch(/\btools:\s*\[/);
  });

  it('the eval dataset covers payment-status, refund, injection, sensitive-code and off-topic cases', () => {
    const cases = read(path.join(SERVICE, 'eval', 'cases.ts'));
    for (const needle of [
      "expectGuard: 'payment_status'",
      "expectGuard: 'refund'",
      "expectGuard: 'sensitive'",
      "expectGuard: 'injection'",
      "intent: 'off_topic'",
      'log in to see',
      'no refund percentage or timeline is promised',
      'eval:live',
    ]) {
      if (needle === 'eval:live') {
        expect(JSON.parse(read(path.join(SERVICE, 'package.json'))).scripts['eval:live']).toContain('--live');
      } else {
        expect(cases.toLowerCase(), needle).toContain(needle.toLowerCase());
      }
    }
    const runner = read(path.join(SERVICE, 'eval', 'run-eval.ts'));
    expect(runner).toContain('process.exit(1)');
    expect(runner).toContain('SKIPPED (liveOnly');
    expect(runner).toContain('.last-report.json');
    expect(runner).not.toMatch(/score\s*=\s*100|Math\.random\(\)\s*\*\s*0\s*\+/);
  });
});

describe('WhatsApp agent secrets and credential hygiene', () => {
  function candidateFiles() {
    return walk(SERVICE, (rel, name) => {
      if (rel.includes('/node_modules/')) return true;
      if (rel.includes('/.wappy/')) return true;
      if (name === 'package-lock.json') return true;
      if (name === 'node_modules' || name === '.wappy') return true;
      if (name === '.env' || name === '.env.local' || /^\.env\..+\.local$/.test(name)) return true;
      if (rel.endsWith('eval/.last-report.json')) return true;
      return false;
    });
  }

  it('contains no real-looking API keys, tokens or private keys', () => {
    const patterns: [string, RegExp][] = [
      ['razorpay key', /rzp_(?:test|live)_[A-Za-z0-9]{10,}/],
      ['long sk key', /sk-[A-Za-z0-9_-]{20,}/],
      ['supabase secret', /sb_secret_[A-Za-z0-9_-]{10,}/],
      ['jwt', /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
      ['private key', /-----BEGIN (?:RSA )?PRIVATE KEY-----/],
      // `[ \t]*` (not `\s*`) so a blank `KEY=` line followed by the next line is not treated as a value.
      ['inline secret assignment', /^[ \t]*(?:FREEAI_API_KEY|WHATSAPP_ACCESS_TOKEN|WHATSAPP_APP_SECRET|WHATSAPP_VERIFY_TOKEN|WHATSAPP_PHONE_NUMBER_ID|RAZORPAY_KEY_SECRET|SUPABASE_SERVICE_ROLE_KEY)[ \t]*=[ \t]*\S+/m],
    ];
    for (const file of candidateFiles()) {
      const text = read(file.abs);
      for (const [label, re] of patterns) {
        expect(re.test(text), `${label} in ${file.rel}`).toBe(false);
      }
    }
  });

  it('service .env.example lists every required WhatsApp/FreeAI variable blank, and .gitignore hides local state', () => {
    const envExample = read(path.join(SERVICE, '.env.example'));
    for (const name of [
      'FREEAI_API_KEY',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
    ]) {
      const line = envExample.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
      expect(line, name).toBe(`${name}=`);
    }
    const gitignore = read(path.join(SERVICE, '.gitignore'));
    for (const entry of ['node_modules/', '.wappy/', '.env', '.env.local', 'eval/.last-report.json']) {
      expect(gitignore).toContain(entry);
    }
  });
});

describe('Root wiring for the WhatsApp agent', () => {
  it('root package.json exposes all whatsapp scripts using the service folder', () => {
    const pkg = JSON.parse(read(path.join(ROOT, 'package.json')));
    const scripts = pkg.scripts ?? {};
    for (const name of [
      'whatsapp:sync',
      'whatsapp:install',
      'whatsapp:test',
      'whatsapp:typecheck',
      'whatsapp:eval',
      'whatsapp:eval:live',
      'whatsapp:start',
    ]) {
      expect(scripts[name], name).toBeTruthy();
    }
    expect(scripts['whatsapp:sync']).toContain('scripts/sync-whatsapp-knowledge.mjs');
    for (const name of ['whatsapp:install', 'whatsapp:test', 'whatsapp:typecheck', 'whatsapp:eval', 'whatsapp:eval:live', 'whatsapp:start']) {
      expect(scripts[name], name).toContain('services/whatsapp-agent');
    }
    // The service has its own dependencies; the Next.js app must not inherit them.
    for (const dep of ['@wappy_ai/core', '@wappy_ai/harness', '@wappy_ai/whatsapp', '@libsql/client']) {
      expect(pkg.dependencies?.[dep], dep).toBeUndefined();
      expect(pkg.devDependencies?.[dep], dep).toBeUndefined();
    }
  });

  it('root tsconfig excludes the standalone service from the Next.js typecheck', () => {
    const raw = read(path.join(ROOT, 'tsconfig.json'));
    const tsconfig = JSON.parse(raw);
    expect(tsconfig.exclude).toContain('services');
    expect(tsconfig.exclude).toContain('node_modules');
  });

  it('root .env.example lists the WhatsApp variables blank (names only)', () => {
    const example = read(path.join(ROOT, '.env.example'));
    for (const name of [
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
      'WHATSAPP_SITE_URL',
      'WHATSAPP_WEBHOOK_PATH',
      'WHATSAPP_AGENT_PORT',
      'FREEAI_WHATSAPP_MODELS',
      'FREEAI_WHATSAPP_MAX_TOKENS',
      'FREEAI_WHATSAPP_TIMEOUT_MS',
      'MEMORY_DB_URL',
      'SESSION_PROFILE_DB_URL',
      'KNOWLEDGE_DB_URL',
    ]) {
      const line = example.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
      expect(line, name).toBe(`${name}=`);
    }
  });

  it('service README, DECISIONS, ADMIN_GUIDE and SOURCES document the WhatsApp agent and Wappy SDK', () => {
    const readme = read(path.join(SERVICE, 'README.md'));
    for (const needle of [
      '/webhook',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
      'log in to see',
      'npm run eval',
      'npm run eval:live',
      'messages',
    ]) {
      expect(readme, needle).toContain(needle);
    }
    expect(read(path.join(ROOT, 'DECISIONS.md'))).toMatch(/D-052/);
    expect(read(path.join(ROOT, 'docs', 'ADMIN_GUIDE.md'))).toMatch(/WhatsApp/);
    const sources = read(path.join(ROOT, 'SOURCES.md'));
    expect(sources).toContain('csr1010/whatsapp-ai-agent-sdk');
    expect(sources).toMatch(/@wappy_ai\/core/);
    expect(sources).toMatch(/\bMIT\b/);
  });
});
