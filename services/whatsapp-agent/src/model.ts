import type { JsonSchema, Model, ModelRequest, ModelResult } from '@wappy_ai/core';
import { DEFAULT_FREEAI_BASE_URL } from './config.ts';
import { maskForModel, parseJsonObject } from './security.ts';

/**
 * FreeAI (OpenAI-compatible) adapter implementing the Wappy `Model` port.
 *
 * - Tries the configured fast free model chain in order with per-model timeouts and a total budget.
 * - Asks for a JSON object when the SDK supplies a responseSchema and validates required fields
 *   before accepting (so an empty/reasoning-only or malformed reply falls through to the next model).
 * - Retries the same model once without `response_format` if the provider rejects it.
 * - Never returns raw JSON as `text`, so the SDK's honest fallback text is used if every model fails.
 * - Masks card numbers/OTP/emails in the prompt before sending anything to FreeAI.
 */

export type ModelCallKind = 'compose' | 'tool_decision' | 'structured' | 'text';

export interface ModelAttemptLog {
  kind: ModelCallKind;
  model: string;
  ok: boolean;
  ms: number;
  error?: string;
}

export interface FreeAiModelOptions {
  apiKey: string;
  baseUrl?: string;
  models: string[];
  maxOutputTokens?: number;
  totalBudgetMs?: number;
  perModelTimeoutMs?: number[];
  temperature?: number;
  fetchImpl?: typeof fetch;
  onAttempt?: (info: ModelAttemptLog) => void;
}

export interface FreeAiModel extends Model {
  calls(): number;
  attempts(): ModelAttemptLog[];
}

const DEFAULT_PER_MODEL_TIMEOUTS = [7000, 5500, 5000];
const DEFAULT_SYSTEM = 'You are the Club T3 GYM WhatsApp support assistant. Reply concisely and truthfully using only the facts provided.';
const TOOL_DECISION_SYSTEM = 'You choose whether one tool should be called to answer a Club T3 GYM customer-support question. Reply with only one JSON object.';

function schemaProps(schema: JsonSchema | undefined): Record<string, unknown> | null {
  if (!schema || typeof schema !== 'object') return null;
  const props = (schema as { properties?: unknown }).properties;
  return props && typeof props === 'object' && !Array.isArray(props) ? (props as Record<string, unknown>) : null;
}

export function modelCallKind(req: Pick<ModelRequest, 'responseSchema'>): ModelCallKind {
  if (!req.responseSchema) return 'text';
  const props = schemaProps(req.responseSchema);
  if (props && 'message' in props) return 'compose';
  if (props && 'toolName' in props) return 'tool_decision';
  return 'structured';
}

function maxTokensFor(kind: ModelCallKind, configured: number): number {
  if (kind === 'compose') return configured;
  if (kind === 'tool_decision') return 400;
  if (kind === 'structured') return 600;
  return 400;
}

function buildUserContent(req: ModelRequest): string {
  let content = maskForModel(req.prompt ?? '');
  if (req.history && req.history.length > 0) {
    const lines = req.history
      .filter((t) => typeof t.text === 'string' && t.text.trim())
      .slice(-8)
      .map((t) => `${t.role}: ${maskForModel(t.text as string).slice(0, 500)}`);
    if (lines.length) content = `Conversation so far:\n${lines.join('\n')}\n\n${content}`;
  }
  if (req.responseSchema) {
    content += `\n\nRespond with ONLY one JSON object matching this JSON Schema (no markdown fences, no commentary):\n${JSON.stringify(req.responseSchema)}`;
  } else {
    content += '\n\nReply with plain text only (no JSON, no markdown fences).';
  }
  return content;
}

function validateStructured(parsed: Record<string, unknown>, schema: JsonSchema): boolean {
  const required = Array.isArray((schema as { required?: unknown }).required) ? ((schema as { required: unknown[] }).required) : [];
  for (const key of required) {
    if (typeof key === 'string' && !(key in parsed)) return false;
  }
  const props = schemaProps(schema);
  if (props && 'message' in props) {
    const msg = parsed.message;
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
    const m = msg as Record<string, unknown>;
    const hasContent = ['text', 'buttons', 'list', 'cta', 'media'].some((k) => k in m);
    if (!hasContent) return false;
  }
  if (props && 'toolName' in props) {
    if (parsed.toolName !== undefined && parsed.toolName !== null && typeof parsed.toolName !== 'string') return false;
    if (parsed.args !== undefined && parsed.args !== null && (typeof parsed.args !== 'object' || Array.isArray(parsed.args))) return false;
  }
  return true;
}

function readErrorCode(bodyText: string): string {
  try {
    const j = JSON.parse(bodyText) as { error?: { code?: string; message?: string } | string; message?: string };
    if (typeof j.error === 'string') return j.error.slice(0, 80);
    return String(j.error?.code || j.error?.message || j.message || '').slice(0, 80);
  } catch {
    return '';
  }
}

interface RawCallOutcome {
  ok: boolean;
  content?: string;
  error?: string;
  fatal?: boolean;
}

async function callOnce(args: {
  fetchImpl: typeof fetch;
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  userContent: string;
  temperature: number;
  maxTokens: number;
  responseFormat: boolean;
  timeoutMs: number;
}): Promise<RawCallOutcome> {
  const url = `${args.baseUrl}/chat/completions`;
  const body: Record<string, unknown> = {
    model: args.model,
    messages: [
      { role: 'system', content: args.system },
      { role: 'user', content: args.userContent },
    ],
    temperature: args.temperature,
    max_tokens: args.maxTokens,
    stream: false,
  };
  if (args.responseFormat) body.response_format = { type: 'json_object' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, args.timeoutMs));
  try {
    const res = await args.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${args.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      if (res.status === 400 && args.responseFormat && /response_format|json_object/i.test(text)) {
        clearTimeout(timer);
        return callOnce({ ...args, responseFormat: false });
      }
      const code = readErrorCode(text);
      return {
        ok: false,
        error: `http_${res.status}${code ? `:${code}` : ''}`,
        fatal: res.status === 401 || res.status === 403,
      };
    }
    const data = (await res.json().catch(() => null)) as
      | { choices?: { message?: { content?: unknown }; finish_reason?: string }[] }
      | null;
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, error: `empty_content${choice?.finish_reason ? `:${choice.finish_reason}` : ''}` };
    }
    return { ok: true, content };
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message));
    return { ok: false, error: aborted ? 'timeout' : 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

export function createFreeAiModel(opts: FreeAiModelOptions): FreeAiModel {
  const baseUrl = (opts.baseUrl || DEFAULT_FREEAI_BASE_URL).replace(/\/+$/, '');
  const fetchImpl = opts.fetchImpl ?? fetch;
  const models = opts.models.length ? opts.models : ['cheaperinference/beam-contributor'];
  const maxOutputTokens = opts.maxOutputTokens ?? 900;
  const totalBudgetMs = opts.totalBudgetMs ?? 14000;
  const perModelTimeouts = opts.perModelTimeoutMs?.length ? opts.perModelTimeoutMs : DEFAULT_PER_MODEL_TIMEOUTS;
  const temperature = opts.temperature ?? 0.2;
  const log: ModelAttemptLog[] = [];
  let callCount = 0;

  return {
    calls: () => callCount,
    attempts: () => [...log],
    async generate(req: ModelRequest): Promise<ModelResult> {
      callCount += 1;
      const kind = modelCallKind(req);
      const started = Date.now();
      const system = req.system?.trim() || (kind === 'tool_decision' ? TOOL_DECISION_SYSTEM : DEFAULT_SYSTEM);
      const userContent = buildUserContent(req);
      const responseFormat = Boolean(req.responseSchema);
      const maxTokens = maxTokensFor(kind, maxOutputTokens);
      const temp = kind === 'tool_decision' ? 0 : temperature;
      let lastError = 'not_attempted';

      for (let i = 0; i < models.length; i += 1) {
        const model = models[i];
        const remaining = totalBudgetMs - (Date.now() - started);
        if (remaining < 1200) {
          lastError = 'total_budget_exhausted';
          break;
        }
        const perModel = perModelTimeouts[Math.min(i, perModelTimeouts.length - 1)] || 6000;
        const timeoutMs = Math.min(perModel, remaining);
        const t0 = Date.now();
        let outcome: RawCallOutcome;
        try {
          outcome = await callOnce({
            fetchImpl,
            baseUrl,
            apiKey: opts.apiKey,
            model,
            system,
            userContent,
            temperature: temp,
            maxTokens,
            responseFormat,
            timeoutMs,
          });
        } catch (err) {
          outcome = { ok: false, error: err instanceof Error ? err.message.slice(0, 80) : 'network_error' };
        }
        const ms = Date.now() - t0;

        if (!outcome.ok || typeof outcome.content !== 'string') {
          lastError = outcome.error || 'unknown_error';
          const info: ModelAttemptLog = { kind, model, ok: false, ms, error: lastError };
          log.push(info);
          opts.onAttempt?.(info);
          if (outcome.fatal) break;
          continue;
        }

        if (!req.responseSchema) {
          const text = outcome.content.trim();
          const info: ModelAttemptLog = { kind, model, ok: true, ms };
          log.push(info);
          opts.onAttempt?.(info);
          return { text };
        }

        const parsed = parseJsonObject(outcome.content);
        if (!parsed || !validateStructured(parsed, req.responseSchema)) {
          lastError = parsed ? 'invalid_structured_output' : 'unparseable_json';
          const info: ModelAttemptLog = { kind, model, ok: false, ms, error: lastError };
          log.push(info);
          opts.onAttempt?.(info);
          continue;
        }
        const info: ModelAttemptLog = { kind, model, ok: true, ms };
        log.push(info);
        opts.onAttempt?.(info);
        return { structured: parsed };
      }

      throw new Error(`freeai_failed:${lastError}`);
    },
  };
}
