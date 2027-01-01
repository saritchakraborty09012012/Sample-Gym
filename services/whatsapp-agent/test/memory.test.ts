import { describe, expect, it } from 'vitest';
import type { Memory, Turn } from '@wappy_ai/core';
import { createSafeMemory } from '../src/memory.ts';

function createRawMemory(): Memory & { turns: Turn[] } {
  const turns: Turn[] = [];
  return {
    turns,
    async load() {
      return [...turns];
    },
    async append(turn) {
      turns.push(turn);
    },
    async recall(_contactId, query) {
      return [`recalled for ${query}: card 4111 1111 1111 1111 email ramesh@example.com`];
    },
  };
}

const turn = (text: string): Turn => ({ id: 't1', contactId: 'c1', role: 'user', text, timestamp: 1 });

describe('createSafeMemory', () => {
  it('redacts card numbers, OTP/CVV/PIN, passwords, emails and personal phones before storage', async () => {
    const raw = createRawMemory();
    const safe = createSafeMemory(raw);
    await safe.append(turn('Card 4111 1111 1111 1111, OTP 654321, CVV 123, password: hunter2, email ramesh@example.com, phone 9876543210'));
    const stored = raw.turns[0].text ?? '';
    expect(stored).not.toContain('4111 1111');
    expect(stored).not.toContain('654321');
    expect(stored).not.toContain('hunter2');
    expect(stored).not.toContain('ramesh@example.com');
    expect(stored).not.toContain('9876543210');
    expect(stored).toContain('[card ending 1111]');
    expect(stored).toContain('[redacted]');
    expect(stored).toContain('r***@example.com');
    // The public gym phone number stays readable.
  });

  it('keeps the public gym phone number readable when stored', async () => {
    const raw = createRawMemory();
    const safe = createSafeMemory(raw);
    await safe.append(turn('Gym ka number 086034 26251 hai'));
    expect(raw.turns[0].text).toBe('Gym ka number 086034 26251 hai');
  });

  it('masks loaded history and recalled snippets too', async () => {
    const raw = createRawMemory();
    raw.turns.push({ id: 't0', contactId: 'c1', role: 'user', text: 'my email ramesh@example.com and card 4111 1111 1111 1111', timestamp: 1 });
    const safe = createSafeMemory(raw);
    const loaded = await safe.load('c1');
    expect(loaded[0].text).not.toContain('ramesh@example.com');
    expect(loaded[0].text).not.toContain('4111 1111');
    const recalled = await safe.recall('c1', 'card');
    expect(recalled[0]).not.toContain('4111 1111');
    expect(recalled[0]).not.toContain('ramesh@example.com');
    expect(recalled[0]).toContain('[card ending 1111]');
  });

  it('passes through turns without text untouched', async () => {
    const raw = createRawMemory();
    const safe = createSafeMemory(raw);
    await safe.append({ id: 't2', contactId: 'c1', role: 'user', meta: { mediaKind: 'image' }, timestamp: 2 });
    expect(raw.turns[0]).toEqual({ id: 't2', contactId: 'c1', role: 'user', meta: { mediaKind: 'image' }, timestamp: 2 });
  });
});
