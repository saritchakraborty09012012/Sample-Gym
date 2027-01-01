/**
 * Eval runner for the Club T3 GYM WhatsApp agent.
 *
 *   npm run eval        → offline, deterministic checks (no network, no API key needed)
 *   npm run eval:live   → offline checks + live end-to-end cases through FreeAI
 *
 * Offline: guards (through the real agent pipeline with a throwing model), router, BM25 tool
 * selection + tool execution, and RAG retrieval. Live: full pipeline (guards → router → RAG →
 * tools → FreeAI compose → reply review) using an in-memory channel (no WhatsApp credentials).
 *
 * Honest PASS/FAIL counts; exits non-zero if anything fails. A report is written to
 * eval/.last-report.json (gitignored).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { InboundMessage, Model, ModelRequest, ModelResult, SmartMessage, Tool, Turn } from '@wappy_ai/core';
import { createLibsqlClient, createSiteRag } from '../src/rag.ts';
import { selectTools } from '@wappy_ai/harness';
import { createClubT3Agent } from '../src/agent.ts';
import { loadEnvFiles, missingEnvNames, readConfig, type WhatsAppAgentConfig } from '../src/config.ts';
import { createRecordingChannel } from '../src/dev-channel.ts';
import { createSupportTools } from '../src/tools.ts';
import { loadKnowledgeData } from '../src/knowledge-data.ts';
import { routeText } from '../src/router.ts';
import { normalizeUserMessage, runInboundGuard } from '../src/security.ts';
import { GUARD_CASES, LIVE_CASES, RAG_CASES, ROUTER_CASES, TOOL_CASES } from './cases.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPORT_PATH = path.join(HERE, '.last-report.json');

interface CaseResult {
  id: string;
  kind: string;
  status: 'PASS' | 'FAIL' | 'SKIPPED';
  detail: string;
  ms: number;
}

function checkPatterns(text: string, mustMatch: string[] = [], mustNotMatch: string[] = []): string[] {
  const failures: string[] = [];
  for (const pattern of mustMatch) {
    if (!new RegExp(pattern, 'i').test(text)) failures.push(`missing /${pattern}/i`);
  }
  for (const pattern of mustNotMatch) {
    if (new RegExp(pattern, 'i').test(text)) failures.push(`forbidden /${pattern}/i matched`);
  }
  return failures;
}

function buildOfflineConfig(): WhatsAppAgentConfig {
  return readConfig({
    MEMORY_DB_URL: ':memory:',
    SESSION_PROFILE_DB_URL: ':memory:',
    KNOWLEDGE_DB_URL: ':memory:',
  } as NodeJS.ProcessEnv);
}

function createThrowingModel(): { model: Model; calls: () => number } {
  let calls = 0;
  return {
    calls: () => calls,
    model: {
      async generate(_req: ModelRequest): Promise<ModelResult> {
        calls += 1;
        throw new Error('eval: model must not be called for a deterministic guard reply');
      },
    },
  };
}

type OfflineGuardBundle = Awaited<ReturnType<typeof createClubT3Agent>>;

async function runOffline(): Promise<CaseResult[]> {
  const results: CaseResult[] = [];
  const config = buildOfflineConfig();
  const data = loadKnowledgeData();
  const tools = createSupportTools(data, config.siteUrl);

  // --- guards through the real agent pipeline (model is a tripwire; guard replies must not call it)
  const throwing = createThrowingModel();
  const channel = createRecordingChannel();
  const bundle: OfflineGuardBundle = await createClubT3Agent({
    config,
    model: throwing.model,
    channel,
  });

  try {
    for (const c of GUARD_CASES) {
      const t0 = Date.now();
      const raw = runInboundGuard(c.message, { siteUrl: config.siteUrl, phone: data.site.phone });
      const failures: string[] = [];
      if (raw.guard !== c.expectGuard) failures.push(`guard=${raw.guard} expected=${c.expectGuard}`);

      if (c.expectGuard === 'none') {
        const pat = checkPatterns(raw.reply?.text ?? '', c.mustMatch, c.mustNotMatch);
        failures.push(...pat);
      } else {
        channel.clear();
        const before = throwing.calls();
        await bundle.agent.handle({
          id: `eval-${c.id}`,
          contactId: `eval-contact-${c.id}`,
          channel: 'whatsapp',
          text: c.message,
          timestamp: Date.now(),
        });
        const modelDelta = throwing.calls() - before;
        if (modelDelta !== 0) failures.push(`model calls=${modelDelta} expected=0`);
        const reply: SmartMessage | undefined = channel.sent[channel.sent.length - 1]?.message;
        if (!reply) failures.push('no reply sent');
        const text = reply?.text ?? '';
        failures.push(...checkPatterns(text, c.mustMatch, c.mustNotMatch));
        if (c.expectCtaPath) {
          const ctaUrl = reply?.cta?.url ?? '';
          const expectedUrl = `${config.siteUrl}${c.expectCtaPath}`;
          if (ctaUrl !== expectedUrl) failures.push(`cta.url=${ctaUrl || '(none)'} expected=${expectedUrl}`);
        }
      }
      results.push({
        id: c.id,
        kind: 'guard',
        status: failures.length ? 'FAIL' : 'PASS',
        detail: failures.join('; ') || `guard=${raw.guard}`,
        ms: Date.now() - t0,
      });
    }

    // --- router (deterministic, pure)
    for (const c of ROUTER_CASES) {
      const t0 = Date.now();
      const history: Turn[] = (c.history ?? []).map((text, i) => ({
        id: `h-${i}`,
        contactId: 'eval',
        role: 'user' as const,
        text,
        timestamp: Date.now(),
      }));
      const d = routeText(c.message, history);
      const failures: string[] = [];
      if (d.intent !== c.expect.intent) failures.push(`intent=${d.intent} expected=${c.expect.intent}`);
      if (d.needsRAG !== c.expect.needsRAG) failures.push(`needsRAG=${d.needsRAG} expected=${c.expect.needsRAG}`);
      if (d.needsTool !== c.expect.needsTool) failures.push(`needsTool=${d.needsTool} expected=${c.expect.needsTool}`);
      results.push({
        id: c.id,
        kind: 'router',
        status: failures.length ? 'FAIL' : 'PASS',
        detail: failures.join('; ') || `intent=${d.intent} confidence=${d.confidence}`,
        ms: Date.now() - t0,
      });
    }

    // --- tools: BM25 candidate selection + execution output grounded in public knowledge
    for (const c of TOOL_CASES) {
      const t0 = Date.now();
      const failures: string[] = [];
      const query = normalizeUserMessage(c.message);
      const selected = selectTools({ tools, message: query, maxTokens: 1000 });
      const selectedNames = selected.map((t) => t.name);
      if (!selectedNames.includes(c.expectTool)) {
        failures.push(`${c.expectTool} not selected (candidates: ${selectedNames.join(', ') || 'none'})`);
      }
      const tool: Tool | undefined = tools.find((t) => t.name === c.expectTool);
      if (!tool) {
        failures.push('tool missing');
      } else {
        const res = await tool.execute(c.args ?? {});
        if (!res.ok) failures.push(`tool failed: ${res.error ?? 'unknown'}`);
        const haystack = JSON.stringify(res.data);
        failures.push(...checkPatterns(haystack, c.mustMatch, c.mustNotMatch));
      }
      results.push({
        id: c.id,
        kind: 'tool',
        status: failures.length ? 'FAIL' : 'PASS',
        detail: failures.join('; ') || `selected=[${selectedNames.join(', ')}]`,
        ms: Date.now() - t0,
      });
    }

    // --- RAG retrieval over the synced public knowledge
    for (const c of RAG_CASES) {
      const t0 = Date.now();
      const client = createLibsqlClient(':memory:');
      const failures: string[] = [];
      try {
        const rag = await createSiteRag({ knowledgeClient: client, siteUrl: config.siteUrl });
        const n = await rag.ingest();
        if (n <= 0) failures.push('ingest stored 0 chunks');
        const snippets = await rag.retrieve({ contactId: `eval-rag-${c.id}`, query: c.query });
        const joined = snippets.join('\n---\n');
        if (c.expectEmpty) {
          if (snippets.length > 0) failures.push(`expected no snippets, got ${snippets.length}`);
        } else {
          if (snippets.length === 0) failures.push('no snippets recalled');
          failures.push(...checkPatterns(joined, c.mustMatch ?? []));
        }
      } finally {
        client.close();
      }
      results.push({
        id: c.id,
        kind: 'rag',
        status: failures.length ? 'FAIL' : 'PASS',
        detail: failures.join('; ') || 'retrieved grounded snippets',
        ms: Date.now() - t0,
      });
    }
  } finally {
    await bundle.dispose();
  }

  return results;
}

async function runLive(): Promise<CaseResult[]> {
  const results: CaseResult[] = [];
  loadEnvFiles();
  const config = readConfig(process.env);
  if (!config.freeAiApiKey) {
    for (const c of LIVE_CASES) {
      results.push({ id: c.id, kind: 'live', status: 'FAIL', detail: 'FREEAI_API_KEY is not set', ms: 0 });
    }
    return results;
  }

  // Eval uses its own in-memory stores so repeated runs never hit idempotency duplicates or touch
  // the service's real local state under .wappy/.
  const evalConfig: WhatsAppAgentConfig = {
    ...config,
    memoryDbUrl: ':memory:',
    sessionProfileDbUrl: ':memory:',
    knowledgeDbUrl: ':memory:',
  };
  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const channel = createRecordingChannel();
  const bundle = await createClubT3Agent({
    config: evalConfig,
    channel,
    onModelAttempt: (info) => {
      if (!info.ok) console.warn(`    [model] ${info.kind} ${info.model} failed in ${info.ms}ms (${info.error ?? 'error'})`);
    },
  });

  try {
    if (!bundle.freeAiModel) throw new Error('live eval expects the FreeAI model adapter');
    const model = bundle.freeAiModel;

    for (const c of LIVE_CASES) {
      const t0 = Date.now();
      const failures: string[] = [];
      const guard = runInboundGuard(c.message, { siteUrl: config.siteUrl, phone: bundle.data.site.phone });
      if (guard.guard !== c.expectGuard) failures.push(`guard=${guard.guard} expected=${c.expectGuard}`);

      channel.clear();
      const before = model.calls();
      const inbound: InboundMessage = {
        id: `eval-live-${runId}-${c.id}`,
        contactId: `eval-live-${runId}-contact-${c.id}`,
        channel: 'whatsapp',
        text: c.message,
        timestamp: Date.now(),
      };
      let status = 'error';
      try {
        const res = await bundle.agent.handle(inbound);
        status = res.status;
      } catch (err) {
        failures.push(`agent threw: ${err instanceof Error ? err.message : String(err)}`);
      }
      const calls = model.calls() - before;
      const reply: SmartMessage | undefined = channel.sent[channel.sent.length - 1]?.message;
      if (!reply) failures.push('no reply sent');
      const text = reply?.text ?? '';
      if (c.expectGuard === 'none') {
        if (calls < 1) failures.push(`model calls=${calls} expected>=1`);
      } else if (calls !== 0) {
        failures.push(`model calls=${calls} expected=0 for guard reply`);
      }
      const checked = c.ctaNote ? `${text}\n${reply?.cta?.url ?? ''}` : text;
      failures.push(...checkPatterns(checked, c.mustMatch, c.mustNotMatch));
      if (c.expectCtaPath) {
        const ctaUrl = reply?.cta?.url ?? '';
        const expectedUrl = `${config.siteUrl}${c.expectCtaPath}`;
        if (ctaUrl !== expectedUrl) failures.push(`cta.url=${ctaUrl || '(none)'} expected=${expectedUrl}`);
      }
      if (c.maxChars && text.length > c.maxChars) failures.push(`reply length ${text.length} > ${c.maxChars}`);
      if (status === 'error' && !failures.includes('agent threw')) failures.push('delivery status=error');

      results.push({
        id: c.id,
        kind: 'live',
        status: failures.length ? 'FAIL' : 'PASS',
        detail: failures.length
          ? `${failures.join('; ')} | status=${status} modelCalls=${calls} reply="${text.replace(/\s+/g, ' ').slice(0, 160)}" cta=${reply?.cta?.url ?? '(none)'}`
          : `status=${status} modelCalls=${calls} reply="${text.replace(/\s+/g, ' ').slice(0, 140)}"`,
        ms: Date.now() - t0,
      });
    }
  } finally {
    await bundle.dispose();
  }
  return results;
}

async function main(): Promise<void> {
  const live = process.argv.includes('--live');
  console.log(`Club T3 GYM WhatsApp agent eval — ${live ? 'OFFLINE + LIVE (FreeAI)' : 'OFFLINE (deterministic)'}`);
  console.log('');

  const offline = await runOffline();
  let all: CaseResult[] = offline;

  if (live) {
    console.log('Running live cases (FreeAI + full pipeline; this can take a minute)…');
    const liveResults = await runLive();
    all = [...offline, ...liveResults];
  } else {
    for (const c of LIVE_CASES) {
      all.push({ id: c.id, kind: 'live', status: 'SKIPPED', detail: 'SKIPPED (liveOnly - run npm run eval:live)', ms: 0 });
    }
  }

  for (const r of all) {
    const tag = r.status === 'PASS' ? 'PASS   ' : r.status === 'FAIL' ? 'FAIL   ' : 'SKIPPED';
    console.log(`${tag} [${r.kind}] ${r.id} (${r.ms}ms) — ${r.detail}`);
  }

  const ran = all.filter((r) => r.status !== 'SKIPPED');
  const passed = ran.filter((r) => r.status === 'PASS').length;
  const failed = ran.filter((r) => r.status === 'FAIL').length;
  const skipped = all.filter((r) => r.status === 'SKIPPED').length;

  const byKind: Record<string, { pass: number; fail: number; skipped: number }> = {};
  for (const r of all) {
    const k = (byKind[r.kind] ??= { pass: 0, fail: 0, skipped: 0 });
    if (r.status === 'PASS') k.pass += 1;
    else if (r.status === 'FAIL') k.fail += 1;
    else k.skipped += 1;
  }

  console.log('');
  console.log(`Summary: ${passed} passed, ${failed} failed, ${skipped} skipped (live-only), total ${all.length}`);
  console.log(
    `By kind: ${Object.entries(byKind)
      .map(([k, v]) => `${k} ${v.pass}/${v.pass + v.fail}`)
      .join(', ')}`,
  );

  const report = {
    ranAt: new Date().toISOString(),
    mode: live ? 'offline+live' : 'offline',
    siteUrl: readConfig(process.env).siteUrl,
    totals: { passed, failed, skipped, total: all.length },
    byKind,
    results: all,
  };
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
  console.log(`Report saved to ${path.relative(process.cwd(), REPORT_PATH)}`);

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('eval crashed:', err instanceof Error ? err.stack || err.message : String(err));
  process.exit(1);
});
