import { describe, expect, it } from 'vitest';
import { autoSessionTitle, pruneHistory, removePromptTurn, upsertSession, type GuideHistorySession, type StoredGuideMessage } from '@/lib/guide/history';

const msg = (id: number, role: 'user' | 'assistant', content: string): StoredGuideMessage => ({ id, role, content });

describe('removePromptTurn (D-051)', () => {
  const base: StoredGuideMessage[] = [
    msg(1, 'user', 'Plans kya hai?'),
    msg(2, 'assistant', 'We have three plans.'),
    msg(3, 'user', 'Timings?'),
    msg(4, 'assistant', 'Mon-Sat 6 AM to 9:30 PM.'),
  ];

  it('removes a prompt together with the assistant reply directly after it', () => {
    expect(removePromptTurn(base, 1)).toEqual([base[2], base[3]]);
    expect(removePromptTurn(base, 3)).toEqual([base[0], base[1]]);
  });

  it('removes a trailing prompt that has no reply yet', () => {
    const withTrailing = [...base, msg(5, 'user', 'Trial chahiye')];
    expect(removePromptTurn(withTrailing, 5)).toEqual(base);
  });

  it('removes a prompt followed by an error reply without touching other turns', () => {
    const withError = [base[0], { ...msg(2, 'assistant', 'Network error'), error: true }, base[2], base[3]];
    expect(removePromptTurn(withError, 1)).toEqual([base[2], base[3]]);
  });

  it('never removes an assistant message when asked with an assistant id', () => {
    expect(removePromptTurn(base, 2)).toEqual(base);
    expect(removePromptTurn(base, 999)).toEqual(base);
  });

  it('does not mutate the input array and tolerates empty or missing input', () => {
    const copy = [...base];
    removePromptTurn(copy, 1);
    expect(copy).toEqual(base);
    expect(removePromptTurn([], 1)).toEqual([]);
  });

  it('returns an empty list when the only prompt is removed', () => {
    const single = [msg(1, 'user', 'Hello'), msg(2, 'assistant', 'Hi!')];
    expect(removePromptTurn(single, 1)).toEqual([]);
  });

  it('feeds the history title from the first remaining prompt after a delete', () => {
    const remaining = removePromptTurn(base, 1);
    expect(autoSessionTitle(remaining, 1000)).toBe('Timings?');
  });
});

describe('history session removal via prune/upsert (D-051 session delete)', () => {
  const session = (id: string, updatedAt: number, first: string): GuideHistorySession => ({
    id,
    title: first,
    createdAt: updatedAt,
    updatedAt,
    role: 'guest',
    messages: [msg(1, 'user', first), msg(2, 'assistant', 'ok')],
  });

  it('filtering one session id out removes only that chat', () => {
    const now = 10_000_000;
    const all = [session('session_aaaaaa', now - 2000, 'First'), session('session_bbbbbb', now - 1000, 'Second')];
    const after = pruneHistory(all.filter((s) => s.id !== 'session_aaaaaa'), now);
    expect(after.map((s) => s.id)).toEqual(['session_bbbbbb']);
  });

  it('re-adding a session after removal keeps it deleted from its old slot', () => {
    const now = 10_000_000;
    const a = session('session_aaaaaa', now - 2000, 'First');
    const b = session('session_bbbbbb', now - 1000, 'Second');
    const afterDelete = pruneHistory([a, b].filter((s) => s.id !== 'session_aaaaaa'), now);
    const afterNew = upsertSession(afterDelete, session('session_cccccc', now, 'Third'), now);
    expect(afterNew.map((s) => s.id)).toEqual(['session_cccccc', 'session_bbbbbb']);
  });
});