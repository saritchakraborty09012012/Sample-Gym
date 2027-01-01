import type { Memory, Turn } from '@wappy_ai/core';
import { maskMessageForStorage } from './security.ts';

function cleanTurn(turn: Turn): Turn {
  if (typeof turn.text !== 'string' || !turn.text) return turn;
  return { ...turn, text: maskMessageForStorage(turn.text) };
}

/**
 * Wraps a Memory implementation so card numbers, OTP/PIN/CVV codes, passwords and personal numbers
 * are redacted before a turn is stored and before history is loaded back for the model.
 */
export function createSafeMemory(inner: Memory): Memory {
  return {
    async load(contactId: string): Promise<Turn[]> {
      const turns = await inner.load(contactId);
      return turns.map(cleanTurn);
    },
    async append(turn: Turn): Promise<void> {
      await inner.append(cleanTurn(turn));
    },
    async recall(contactId: string, query: string): Promise<string[]> {
      const out = await inner.recall(contactId, query);
      return out.map((s) => maskMessageForStorage(s));
    },
  };
}
