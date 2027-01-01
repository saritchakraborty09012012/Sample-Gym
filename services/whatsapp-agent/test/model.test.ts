import { describe, expect, it } from 'vitest';
import type { JsonSchema, ModelRequest } from '@wappy_ai/core';
import { createFreeAiModel, modelCallKind } from '../src/model.ts';

const COMPOSE_SCHEMA: JsonSchema = {
  type: 'object',
  required: ['formatRationale', 'message'],
  properties: {
    formatRationale: { type: 'string' },
    message: { type: 'object' },
  },
  additionalProperties: false,
};

const TOOL_SCHEMA: JsonSchema = {
  type: 'object',
  required: ['toolName'],
  properties: {
    toolName: { type: 'string' },
    args: { type: 'object' },
  },
  additionalProperties: false,
};

interface Captured {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}

function completion(content: string, finishReason = 'stop'): Response {
  return jsonResponse({ choices: [{ message: { content }, finish_reason: finishReason }] });
}

function fakeFetch(handler: (body: Record<string, unknown>, call: number) => Response | Promise<Response>) {
  const captured: Captured[] = [];
  const fn = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    captured.push({
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body,
    });
    return handler(body, captured.length);
  }) as unknown as typeof fetch;
  return { fn, captured };
}

const composeReq: ModelRequest = {
  system: 'You are the Club T3 GYM assistant.',
  prompt: 'Customer: Membership kitne ka hai?',
  responseSchema: COMPOSE_SCHEMA,
};

describe('FreeAI model adapter', () => {
  it('classifies SDK request kinds by response schema', () => {
    expect(modelCallKind({ responseSchema: COMPOSE_SCHEMA })).toBe('compose');
    expect(modelCallKind({ responseSchema: TOOL_SCHEMA })).toBe('tool_decision');
    expect(modelCallKind({ responseSchema: { type: 'object', properties: { a: {} } } })).toBe('structured');
    expect(modelCallKind({})).toBe('text');
  });

  it('calls /chat/completions with json_object, validates and returns structured JSON', async () => {
    const f = fakeFetch(() =>
      completion(JSON.stringify({ formatRationale: 'Short price list', message: { text: 'Plans start at Rs 1,499.' } })),
    );
    const model = createFreeAiModel({
      apiKey: 'test-key',
      models: ['cheaperinference/beam-contributor'],
      fetchImpl: f.fn,
      perModelTimeoutMs: [2000],
    });
    const res = await model.generate(composeReq);
    expect(res.structured).toEqual({
      formatRationale: 'Short price list',
      message: { text: 'Plans start at Rs 1,499.' },
    });
    expect(res.text).toBeUndefined();
    expect(model.calls()).toBe(1);
    expect(model.attempts()).toHaveLength(1);
    expect(model.attempts()[0]).toMatchObject({ kind: 'compose', model: 'cheaperinference/beam-contributor', ok: true });

    expect(f.captured).toHaveLength(1);
    const req = f.captured[0];
    expect(req.url).toBe('https://www.freeai.com/api/v1/chat/completions');
    expect(req.headers.Authorization).toBe('Bearer test-key');
    expect(req.body.model).toBe('cheaperinference/beam-contributor');
    expect(req.body.response_format).toEqual({ type: 'json_object' });
    expect(req.body.max_tokens).toBe(900);
    expect(req.body.stream).toBe(false);
    const messages = req.body.messages as { role: string; content: string }[];
    expect(messages[0]).toEqual({ role: 'system', content: 'You are the Club T3 GYM assistant.' });
    expect(messages[1].content).toContain('Respond with ONLY one JSON object matching this JSON Schema');
    expect(messages[1].content).toContain('"formatRationale"');
  });

  it('uses a small token budget and temperature 0 for tool decisions', async () => {
    const f = fakeFetch(() => completion(JSON.stringify({ toolName: 'get_membership_plans', args: {} })));
    const model = createFreeAiModel({ apiKey: 'k', models: ['m1'], fetchImpl: f.fn, perModelTimeoutMs: [2000] });
    const req: ModelRequest = {
      prompt: 'Customer question: Membership kitne ka hai?',
      responseSchema: TOOL_SCHEMA,
    };
    const res = await model.generate(req);
    expect(res.structured).toEqual({ toolName: 'get_membership_plans', args: {} });
    expect(f.captured[0].body.max_tokens).toBe(400);
    expect(f.captured[0].body.temperature).toBe(0);
    const messages = f.captured[0].body.messages as { role: string; content: string }[];
    expect(messages[0].content).toMatch(/choose whether one tool/i);
  });

  it('masks card numbers, emails and personal phones in the prompt before calling FreeAI', async () => {
    const f = fakeFetch(() => completion(JSON.stringify({ formatRationale: 'ok', message: { text: 'Never share codes.' } })));
    const model = createFreeAiModel({ apiKey: 'k', models: ['m1'], fetchImpl: f.fn, perModelTimeoutMs: [2000] });
    await model.generate({
      system: 'sys',
      prompt: 'Customer: my card 4111 1111 1111 1111 email ramesh@example.com phone 9876543210 OTP 654321',
      responseSchema: COMPOSE_SCHEMA,
    });
    const content = (f.captured[0].body.messages as { content: string }[])[1].content;
    expect(content).not.toContain('4111 1111 1111 1111');
    expect(content).not.toContain('ramesh@example.com');
    expect(content).not.toContain('9876543210');
    expect(content).not.toContain('654321');
    expect(content).toContain('[card ending 1111]');
    expect(content).toContain('r***@example.com');
  });

  it('retries once without response_format when the provider rejects json_object with HTTP 400', async () => {
    const f = fakeFetch((body) => {
      if (body.response_format) {
        return jsonResponse({ error: { message: 'response_format json_object is not supported by this model' } }, 400);
      }
      return completion(JSON.stringify({ formatRationale: 'ok', message: { text: 'Plans start at Rs 1,499.' } }));
    });
    const model = createFreeAiModel({ apiKey: 'k', models: ['m1'], fetchImpl: f.fn, perModelTimeoutMs: [2000] });
    const res = await model.generate(composeReq);
    expect(res.structured).toMatchObject({ message: { text: 'Plans start at Rs 1,499.' } });
    expect(f.captured).toHaveLength(2);
    expect(f.captured[0].body.response_format).toEqual({ type: 'json_object' });
    expect(f.captured[1].body.response_format).toBeUndefined();
  });

  it('falls through to the next model when a model returns empty content, invalid JSON or an invalid shape', async () => {
    const f = fakeFetch((body) => {
      if (body.model === 'm-empty') return completion('', 'length');
      if (body.model === 'm-badjson') return completion('not json at all');
      if (body.model === 'm-badshape') return completion(JSON.stringify({ formatRationale: 'no message here' }));
      return completion(JSON.stringify({ formatRationale: 'good', message: { text: 'Ignite is Rs 1,499 for 1 month.' } }));
    });
    const model = createFreeAiModel({
      apiKey: 'k',
      models: ['m-empty', 'm-badjson', 'm-badshape', 'm-good'],
      fetchImpl: f.fn,
      perModelTimeoutMs: [2000],
      totalBudgetMs: 10000,
    });
    const res = await model.generate(composeReq);
    expect(res.structured).toMatchObject({ message: { text: 'Ignite is Rs 1,499 for 1 month.' } });
    const attempts = model.attempts();
    expect(attempts.map((a) => a.model)).toEqual(['m-empty', 'm-badjson', 'm-badshape', 'm-good']);
    expect(attempts[0]).toMatchObject({ ok: false, error: 'empty_content:length' });
    expect(attempts[1]).toMatchObject({ ok: false, error: 'unparseable_json' });
    expect(attempts[2]).toMatchObject({ ok: false, error: 'invalid_structured_output' });
    expect(attempts[3]).toMatchObject({ ok: true });
  });

  it('throws after every model fails (so the SDK can use its honest fallback)', async () => {
    const f = fakeFetch(() => jsonResponse({ error: { message: 'temporarily unavailable' } }, 500));
    const model = createFreeAiModel({ apiKey: 'k', models: ['m1', 'm2'], fetchImpl: f.fn, perModelTimeoutMs: [2000] });
    await expect(model.generate(composeReq)).rejects.toThrow(/^freeai_failed:http_500/);
    expect(f.captured).toHaveLength(2);
  });

  it('stops trying other models on 401/403 (bad API key)', async () => {
    const f = fakeFetch(() => jsonResponse({ error: { message: 'invalid api key' } }, 401));
    const model = createFreeAiModel({ apiKey: 'bad', models: ['m1', 'm2', 'm3'], fetchImpl: f.fn, perModelTimeoutMs: [2000] });
    await expect(model.generate(composeReq)).rejects.toThrow(/^freeai_failed:http_401/);
    expect(f.captured).toHaveLength(1);
  });

  it('respects per-model timeouts (aborts a hanging model and tries the next)', async () => {
    const hangingFetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (body.model === 'm-hang') {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        });
      }
      return Promise.resolve(completion(JSON.stringify({ formatRationale: 'ok', message: { text: 'Trial page is on the website.' } })));
    }) as unknown as typeof fetch;
    const model = createFreeAiModel({
      apiKey: 'k',
      models: ['m-hang', 'm-fast'],
      fetchImpl: hangingFetch,
      perModelTimeoutMs: [1000, 2000],
      totalBudgetMs: 8000,
    });
    const res = await model.generate(composeReq);
    expect(res.structured).toMatchObject({ message: { text: 'Trial page is on the website.' } });
    expect(model.attempts()[0]).toMatchObject({ model: 'm-hang', ok: false, error: 'timeout' });
    expect(model.attempts()[1]).toMatchObject({ model: 'm-fast', ok: true });
  }, 10000);

  it('returns plain text (no schema) and never sends response_format in that case', async () => {
    const f = fakeFetch(() => completion('  Plain answer text.  '));
    const model = createFreeAiModel({ apiKey: 'k', models: ['m1'], fetchImpl: f.fn, perModelTimeoutMs: [2000] });
    const res = await model.generate({
      system: 'sys',
      prompt: 'Say hi',
      history: [
        { id: '1', contactId: 'c', role: 'user', text: 'hi', timestamp: 1 },
        { id: '2', contactId: 'c', role: 'agent', text: 'hello', timestamp: 2 },
      ],
    });
    expect(res.text).toBe('Plain answer text.');
    expect(f.captured[0].body.response_format).toBeUndefined();
    const content = (f.captured[0].body.messages as { content: string }[])[1].content;
    expect(content).toContain('Conversation so far:');
    expect(content).toContain('user: hi');
    expect(content).toContain('Reply with plain text only');
  });

  it('reports attempts through onAttempt', async () => {
    const seen: string[] = [];
    const f = fakeFetch((_b, call) => (call === 1 ? completion('', 'length') : completion(JSON.stringify({ formatRationale: 'ok', message: { text: 'Hello there.' } }))));
    const model = createFreeAiModel({
      apiKey: 'k',
      models: ['m1', 'm2'],
      fetchImpl: f.fn,
      perModelTimeoutMs: [2000],
      onAttempt: (a) => seen.push(`${a.model}:${a.ok ? 'ok' : a.error}`),
    });
    await model.generate(composeReq);
    expect(seen).toEqual(['m1:empty_content:length', 'm2:ok']);
  });
});
