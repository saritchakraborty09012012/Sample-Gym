import { describe, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { ensureMemberInviteForPurchaseTx } from '@/lib/fulfillment';

type FakeQuery = { text: string; values: unknown[] };

/** Fake TransactionSql: answers the tagged-template queries in order and records them. */
function fakeTx(script: Array<() => unknown[]>) {
  let i = 0;
  const queries: FakeQuery[] = [];
  const tx = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    queries.push({ text: strings.join('?'), values });
    const result = i < script.length ? script[i++]() : [];
    return Promise.resolve(result);
  }) as unknown as TransactionSql;
  (tx as unknown as { json: (v: unknown) => unknown }).json = (v: unknown) => v;
  return { tx, queries };
}

describe('ensureMemberInviteForPurchaseTx (D-064: paid guest purchase auto-adds a member)', () => {
  it('creates a pending member invite from the membership buyer details', async () => {
    const { tx, queries } = fakeTx([
      () => [{ id: 'm1', user_id: null, member_email: 'buyer@example.com', member_name: 'Riya Das', member_phone: '9876543210' }],
      () => [],
      () => [{ id: 'r1' }],
      () => [],
    ]);
    await ensureMemberInviteForPurchaseTx(tx, 'm1');
    expect(queries).toHaveLength(4);
    // insert into public.account_registry (email, kind, full_name, phone, status, added_by_email)
    const insert = queries[2];
    expect(insert.text).toContain('insert into public.account_registry');
    expect(insert.values).toEqual(['buyer@example.com', 'Riya Das', '9876543210']);
  });

  it('does nothing when the membership already has a user (signed-in member)', async () => {
    const { tx, queries } = fakeTx([
      () => [{ id: 'm1', user_id: 'u1', member_email: null, member_name: null, member_phone: null }],
    ]);
    await ensureMemberInviteForPurchaseTx(tx, 'm1');
    expect(queries).toHaveLength(1);
  });

  it('does nothing when the buyer has no email', async () => {
    const { tx, queries } = fakeTx([
      () => [{ id: 'm1', user_id: null, member_email: null, member_name: 'X', member_phone: null }],
    ]);
    await ensureMemberInviteForPurchaseTx(tx, 'm1');
    expect(queries).toHaveLength(1);
  });

  it('refreshes a pending member invite instead of duplicating it', async () => {
    const { tx, queries } = fakeTx([
      () => [{ id: 'm1', user_id: null, member_email: 'buyer@example.com', member_name: null, member_phone: null }],
      () => [{ id: 'r1', kind: 'member', status: 'pending' }],
    ]);
    await ensureMemberInviteForPurchaseTx(tx, 'm1');
    expect(queries).toHaveLength(3);
    expect(queries[2].text).toContain('update public.account_registry');
  });

  it('leaves an existing admin/trainer or active account untouched', async () => {
    const { tx, queries } = fakeTx([
      () => [{ id: 'm1', user_id: null, member_email: 'buyer@example.com', member_name: null, member_phone: null }],
      () => [{ id: 'r1', kind: 'admin', status: 'active' }],
    ]);
    await ensureMemberInviteForPurchaseTx(tx, 'm1');
    expect(queries).toHaveLength(2);
  });
});
