export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type LlmMessage = { role: 'system' | 'user' | 'assistant'; content: string | LlmContentPart[] };

export type LlmAttempt = { model: string; ok: boolean; error?: string; ms: number };

export type LlmCallResult = { content: string; model: string };

// Fast non-heavy reasoning models first (measured ~2.4-3.8 s on FreeAI); auto/* used only as backup.
// D-068: several free models accept image_url (vision) too, so the chain keeps extra fast fallbacks for screenshots.
const DEFAULT_GUIDE_CHAIN = [
  'cheaperinference/beam-contributor',
  'cheaperinference/flint-v1.1',
  'cheaperinference/nemotron-3.5-lightning-free',
  'cheaperinference/glyph-cluster',
  'auto/reasoning:free',
  'auto/chat:free',
];

export function freeAiConfigured(): boolean {
  return Boolean(process.env.FREEAI_API_KEY);
}

/** Ordered model list for automatic fallback. Env overrides are optional; defaults use fast free models. */
export function getModelChain(kind: 'guide' | 'mechanic' = 'guide'): string[] {
  const chain: string[] = [];
  const add = (m: string | undefined | null) => {
    const v = (m || '').trim();
    if (v && !chain.includes(v)) chain.push(v);
  };
  const override = kind === 'mechanic' ? process.env.FREEAI_MECHANIC_MODELS : process.env.FREEAI_GUIDE_MODELS;
  if (override) {
    for (const m of override.split(',')) add(m);
  } else {
    for (const m of DEFAULT_GUIDE_CHAIN) add(m);
  }
  if (kind === 'mechanic') add(process.env.FREEAI_MECHANIC_MODEL);
  add(process.env.FREEAI_MODEL);
  return chain.length ? chain : [...DEFAULT_GUIDE_CHAIN];
}

type ModelCallOutcome =
  | { ok: true; content: string; model: string }
  | { ok: false; error: string; model: string; abort?: boolean };

async function callModelOnce(model: string, messages: LlmMessage[], opts: { maxTokens: number; timeoutMs: number; temperature: number; responseFormat: boolean }): Promise<ModelCallOutcome> {
  const key = process.env.FREEAI_API_KEY;
  if (!key) return { ok: false, error: 'not_configured', model };
  const base = (process.env.FREEAI_API_BASE_URL || 'https://www.freeai.com/api/v1').replace(/\/+$/, '');
  const url = `${base}/chat/completions`;
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
    stream: false,
  };
  if (opts.responseFormat) body.response_format = { type: 'json_object' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, opts.timeoutMs));
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      // Some OpenAI-compatible providers reject response_format; retry the same model without it.
      if (res.status === 400 && opts.responseFormat && /response_format|json_object/i.test(text)) {
        clearTimeout(timer);
        return callModelOnce(model, messages, { ...opts, responseFormat: false });
      }
      const code = (() => {
        try {
          const j = JSON.parse(text) as { error?: { code?: string; message?: string } | string; message?: string };
          if (typeof j.error === 'string') return j.error.slice(0, 80);
          return (j.error?.code || j.error?.message || j.message || '').slice(0, 80);
        } catch {
          return '';
        }
      })();
      return { ok: false, error: `http_${res.status}${code ? `:${code}` : ''}`, model };
    }
    const data = (await res.json().catch(() => null)) as
      | { choices?: { message?: { content?: unknown }; finish_reason?: string }[] }
      | null;
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, error: `empty_content${data?.choices?.[0]?.finish_reason ? `:${data.choices[0].finish_reason}` : ''}`, model };
    }
    return { ok: true, content, model };
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message));
    return { ok: false, error: aborted ? 'timeout' : 'network_error', model, abort: aborted };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the free AI API with a fast model and automatic fallback across models.
 * `validate` turns raw model text into a typed value or null (invalid/leaky output).
 * Tries each model in order until one returns a valid value. Never throws.
 */
export async function generateWithFallback<T>(input: {
  messages: LlmMessage[];
  validate: (raw: string) => T | null;
  kind?: 'guide' | 'mechanic';
  maxTokens?: number;
  temperature?: number;
  totalBudgetMs?: number;
  perModelTimeoutMs?: number[];
}): Promise<{ value: T; model: string; attempts: LlmAttempt[] } | { value: null; model: null; attempts: LlmAttempt[] }> {
  const chain = getModelChain(input.kind || 'guide');
  const started = Date.now();
  const totalBudget = input.totalBudgetMs ?? 11000;
  // Guide: beam-contributor needs ~4.5-5.2 s for a full JSON reply (measured), so the first timeout must clear
  // that or every free-form question times out and falls back. Later models only get whatever budget is left.
  const defaultTimeouts = input.perModelTimeoutMs ?? (input.kind === 'mechanic' ? [5000, 6000, 7000] : [7000, 4500, 3000]);
  const attempts: LlmAttempt[] = [];
  if (!freeAiConfigured()) return { value: null, model: null, attempts: [{ model: 'none', ok: false, error: 'not_configured', ms: 0 }] };

  for (let i = 0; i < chain.length; i += 1) {
    const model = chain[i];
    const elapsed = Date.now() - started;
    const remaining = totalBudget - elapsed;
    if (remaining < 1500) break;
    const perModel = defaultTimeouts[Math.min(i, defaultTimeouts.length - 1)] || 9000;
    const t0 = Date.now();
    const outcome = await callModelOnce(model, input.messages, {
      maxTokens: input.maxTokens ?? 700,
      timeoutMs: Math.min(perModel, remaining),
      temperature: input.temperature ?? 0.2,
      responseFormat: true,
    });
    if (!outcome.ok) {
      attempts.push({ model, ok: false, error: outcome.error, ms: Date.now() - t0 });
      continue; // timeout, rate-limit, empty reasoning output, network error: try the next model
    }
    let value: T | null = null;
    try {
      value = input.validate(outcome.content);
    } catch {
      value = null;
    }
    if (value === null) {
      attempts.push({ model, ok: false, error: 'invalid_output', ms: Date.now() - t0 });
      continue;
    }
    attempts.push({ model, ok: true, ms: Date.now() - t0 });
    return { value, model, attempts };
  }
  return { value: null, model: null, attempts };
}
