import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GROQ_VISION_MODEL,
  generateWithFallback,
  getVisionModelChain,
  groqConfigured,
  messagesHaveImage,
  type LlmMessage,
} from '@/lib/guide/llm';

const ENV_KEYS = [
  'GROQ_API_KEY',
  'GROQ_VISION_MODEL',
  'GROQ_VISION_MODELS',
  'GROQ_API_BASE_URL',
  'FREEAI_API_KEY',
  'FREEAI_API_BASE_URL',
  'FREEAI_MODEL',
  'FREEAI_GUIDE_MODELS',
] as const;

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHgQCAf2uK0sAAAAASUVORK5CYII=';

const imageMessages: LlmMessage[] = [
  { role: 'system', content: 'vision prompt' },
  {
    role: 'user',
    content: [
      { type: 'text', text: 'screen pe kya hai?' },
      { type: 'image_url', image_url: { url: TINY_PNG } },
    ],
  },
];
const textMessages: LlmMessage[] = [
  { role: 'system', content: 'text prompt' },
  { role: 'user', content: 'What are the gym timings?' },
];

let saved: Array<[string, string | undefined]> = [];

beforeEach(() => {
  saved = ENV_KEYS.map((k) => [k, process.env[k]] as [string, string | undefined]);
  for (const k of ENV_KEYS) delete process.env[k];
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function mockGroqOk(content = '{"reply":"ok"}') {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const validateJson = (raw: string) => {
  try {
    return JSON.parse(raw) as { reply: string };
  } catch {
    return null;
  }
};

describe('D-069 Groq vision provider routing', () => {
  it('defaults the vision chain to qwen/qwen3.8-27b and allows env overrides', () => {
    expect(getVisionModelChain()).toEqual([DEFAULT_GROQ_VISION_MODEL]);
    expect(DEFAULT_GROQ_VISION_MODEL).toBe('qwen/qwen3.8-27b');
    process.env.GROQ_VISION_MODEL = 'openai/gpt-oss-120b';
    expect(getVisionModelChain()).toEqual([DEFAULT_GROQ_VISION_MODEL, 'openai/gpt-oss-120b']);
    process.env.GROQ_VISION_MODELS = 'vision-a, vision-b';
    process.env.GROQ_VISION_MODEL = 'vision-c';
    expect(getVisionModelChain()).toEqual(['vision-a', 'vision-b', 'vision-c']);
  });

  it('detects image parts and the Groq key', () => {
    expect(messagesHaveImage(imageMessages)).toBe(true);
    expect(messagesHaveImage(textMessages)).toBe(false);
    expect(groqConfigured()).toBe(false);
    process.env.GROQ_API_KEY = 'groq-test';
    expect(groqConfigured()).toBe(true);
  });

  it('never sends screenshots to FreeAI (rejects locally before any network call)', async () => {
    process.env.FREEAI_API_KEY = 'freeai-test';
    const fetchMock = mockGroqOk();
    for (const provider of [undefined, 'freeai'] as const) {
      const out = await generateWithFallback({
        messages: imageMessages,
        validate: validateJson,
        provider,
      });
      expect(out.value).toBeNull();
      expect(out.attempts[0]).toMatchObject({ error: 'vision_requires_groq', ok: false });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never sends text jobs to Groq (rejects locally before any network call)', async () => {
    process.env.GROQ_API_KEY = 'groq-test';
    const fetchMock = mockGroqOk();
    const out = await generateWithFallback({
      messages: textMessages,
      validate: validateJson,
      provider: 'groq',
    });
    expect(out.value).toBeNull();
    expect(out.attempts[0]).toMatchObject({ error: 'groq_vision_only', ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a screenshot to Groq chat completions with the Groq key and vision model', async () => {
    process.env.GROQ_API_KEY = 'groq-test';
    // No FREEAI_API_KEY on purpose: vision must not depend on FreeAI.
    const fetchMock = mockGroqOk('{"reply":"Screen pe membership page hai."}');
    const out = await generateWithFallback({
      messages: imageMessages,
      validate: validateJson,
      provider: 'groq',
    });
    expect(out.value).toEqual({ reply: 'Screen pe membership page hai.' });
    if (out.value) expect(out.model).toBe('qwen/qwen3.8-27b');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer groq-test');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('qwen/qwen3.8-27b');
    expect(JSON.stringify(body.messages)).toContain('image_url');
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('returns not_configured for vision when GROQ_API_KEY is missing (even if FreeAI key exists)', async () => {
    process.env.FREEAI_API_KEY = 'freeai-test';
    const fetchMock = mockGroqOk();
    const out = await generateWithFallback({
      messages: imageMessages,
      validate: validateJson,
      provider: 'groq',
    });
    expect(out.value).toBeNull();
    expect(out.attempts[0]).toMatchObject({ error: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a Groq rate limit (429) as a failed attempt and falls through to the next vision model', async () => {
    process.env.GROQ_API_KEY = 'groq-test';
    process.env.GROQ_VISION_MODELS = 'vision-a, vision-b';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded', message: 'Rate limit reached' } }), { status: 429 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"second ok"}' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateWithFallback({
      messages: imageMessages,
      validate: validateJson,
      provider: 'groq',
    });
    expect(out.value).toEqual({ reply: 'second ok' });
    if (out.value) expect(out.model).toBe('vision-b');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(fetchMock.mock.calls[0][1])).toContain('vision-a');
    expect(JSON.stringify(fetchMock.mock.calls[1][1])).toContain('vision-b');
  });

  it('keeps text jobs on FreeAI chat completions', async () => {
    process.env.FREEAI_API_KEY = 'freeai-test';
    const fetchMock = mockGroqOk('{"reply":"6 AM to 9:30 PM"}');
    const out = await generateWithFallback({
      messages: textMessages,
      validate: validateJson,
      provider: 'freeai',
    });
    expect(out.value).toEqual({ reply: '6 AM to 9:30 PM' });
    if (out.value) expect(out.model).toBe('cheaperinference/beam-contributor');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://www.freeai.com/api/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer freeai-test');
  });
});
