import type { Agent, Clock, InboundMessage, Memory, MessageChannel, Model, SmartMessage, Tool, TraceEvent, Tracer, TracedSystem } from '@wappy_ai/core';
import { createInMemoryTracer, systemClock } from '@wappy_ai/core';
import {
  createAgent,
  createContextBudget,
  createLibsqlMemory,
  createLibsqlSessionProfileStore,
  createSkillRegistry,
  createToolInvoker,
  type Knowledge,
} from '@wappy_ai/harness';
import { createWhatsAppChannel } from '@wappy_ai/whatsapp';
import { readConfig, type WhatsAppAgentConfig } from './config.ts';
import { createSupportSkill, SUPPORT_SKILL_NAME } from './guards.ts';
import { buildInstructions } from './instructions.ts';
import { allowedPublicPaths, loadKnowledgeData, type PublicSiteKnowledge } from './knowledge-data.ts';
import { createSafeMemory } from './memory.ts';
import { createFreeAiModel, type FreeAiModel, type ModelAttemptLog } from './model.ts';
import { createSiteRag, createLibsqlClient } from './rag.ts';
import { createClubT3Router } from './router.ts';
import { normalizeUserMessage, reviewComposedReply } from './security.ts';
import { createSupportTools } from './tools.ts';
import type { Client } from '@libsql/client';

export interface CreateClubT3AgentOptions {
  env?: NodeJS.ProcessEnv;
  config?: WhatsAppAgentConfig;
  /** Injectable model (tests/eval). Defaults to the FreeAI adapter from config. */
  model?: Model;
  /** Injectable channel (tests/eval/local chat). Defaults to the WhatsApp Cloud API channel. */
  channel?: MessageChannel;
  clock?: Clock;
  tracer?: Tracer;
  onModelAttempt?: (info: ModelAttemptLog) => void;
  onToolFailure?: (info: { toolName: string; error: string }) => void;
}

export interface ClubT3AgentBundle {
  agent: Agent;
  config: WhatsAppAgentConfig;
  data: PublicSiteKnowledge;
  channel: MessageChannel;
  model: Model;
  freeAiModel?: FreeAiModel;
  tools: Tool[];
  knowledge: Knowledge;
  tracer: Tracer;
  allowedPaths: Set<string>;
  dispose(): Promise<void>;
}

/** Small bounded tracer so a long-running process never grows memory without limit. */
export function createBoundedTracer(clock: Pick<Clock, 'now'> = systemClock, limit = 200): Tracer {
  const events: TraceEvent[] = [];
  const touchedSystems = new Set<TracedSystem>();
  return {
    record(system: TracedSystem, event: string, data?: unknown) {
      touchedSystems.add(system);
      events.push({ system, event, data, at: clock.now() });
      if (events.length > limit) events.splice(0, events.length - limit);
    },
    touched: () => new Set(touchedSystems),
    events: () => [...events],
  };
}

export async function createClubT3Agent(options: CreateClubT3AgentOptions = {}): Promise<ClubT3AgentBundle> {
  const config = options.config ?? readConfig(options.env ?? process.env);
  const clock = options.clock ?? systemClock;
  const data = loadKnowledgeData();
  const phone = data.site.phone;
  const allowedPaths = allowedPublicPaths(data);

  // --- persistence (LibSQL local files; the service has no Postgres/Supabase/Razorpay client) ---
  const memoryClient = createLibsqlClient(config.memoryDbUrl);
  const profileClient = createLibsqlClient(config.sessionProfileDbUrl);
  const knowledgeClient = createLibsqlClient(config.knowledgeDbUrl);
  const clients: Client[] = [memoryClient, profileClient, knowledgeClient];

  const memory: Memory = createSafeMemory(createLibsqlMemory({ client: memoryClient }));
  const sessionProfileStore = createLibsqlSessionProfileStore({ client: profileClient });

  // --- RAG over the synced public site knowledge ---
  const rag = await createSiteRag({ knowledgeClient, siteUrl: config.siteUrl });
  await rag.ingest();

  // --- model: FreeAI adapter unless a test injects one ---
  let freeAiModel: FreeAiModel | undefined;
  let model: Model;
  if (options.model) {
    model = options.model;
  } else {
    freeAiModel = createFreeAiModel({
      apiKey: config.freeAiApiKey,
      baseUrl: config.freeAiBaseUrl,
      models: config.modelChain,
      maxOutputTokens: config.maxOutputTokens,
      totalBudgetMs: config.totalModelBudgetMs,
      onAttempt: options.onModelAttempt,
    });
    model = freeAiModel;
  }

  // --- read-only support tools (public knowledge only; no payment/member/admin access) ---
  const tools = createSupportTools(data, config.siteUrl);

  // --- channel: WhatsApp Cloud API unless injected ---
  const channel: MessageChannel =
    options.channel ??
    createWhatsAppChannel({
      phoneNumberId: config.phoneNumberId,
      accessToken: config.accessToken,
      ...(config.graphApiBaseUrl ? { graphApiBaseUrl: config.graphApiBaseUrl } : {}),
      clock,
    });

  // --- skill with deterministic guard hook ---
  const supportSkill = createSupportSkill({ siteUrl: config.siteUrl, phone });
  const skills = createSkillRegistry();
  skills.register(supportSkill);

  const tracer = options.tracer ?? createBoundedTracer(clock);
  const router = createClubT3Router();

  const invokeTools = createToolInvoker({
    model,
    tools,
    contextTurns: 4,
    onToolFailure: (info) => options.onToolFailure?.(info),
  });

  const instructions = buildInstructions(config.siteUrl, data);

  const rawAgent = createAgent({
    channel,
    memory,
    router,
    model,
    clock,
    tracer,
    skills,
    sessionProfileStore,
    sessionProfileTtlMs: 30 * 60 * 1000,
    maxRecentTurns: 12,
    contextBudget: createContextBudget('unrecognized'),
    instructions,
    tools,
    invokeTools,
    retrieveRag: rag.retrieve,
    reviewReply: ({ reply, message }) => {
      const replaced = reviewComposedReply(
        reply,
        message.text ?? '',
        { siteUrl: config.siteUrl, phone },
        allowedPaths,
      );
      return replaced ? { reply: replaced as SmartMessage } : undefined;
    },
  });

  // Normalise inbound text (NFKC, strip control chars, collapse whitespace) before the SDK sees it.
  // Length bounding stays with the SDK (truncates >4000 chars, politely refuses >20000 chars).
  const agent: Agent = {
    async handle(message: InboundMessage) {
      const normalized: InboundMessage =
        typeof message.text === 'string'
          ? { ...message, text: normalizeUserMessage(message.text, 20000) }
          : message;
      return rawAgent.handle(normalized);
    },
  };

  return {
    agent,
    config,
    data,
    channel,
    model,
    freeAiModel,
    tools,
    knowledge: rag.knowledge,
    tracer,
    allowedPaths,
    async dispose() {
      for (const c of clients) {
        try {
          c.close();
        } catch {
          // best-effort close
        }
      }
    },
  };
}

/** Re-export for tests/scripts that want a clean in-memory tracer. */
export { createInMemoryTracer };
