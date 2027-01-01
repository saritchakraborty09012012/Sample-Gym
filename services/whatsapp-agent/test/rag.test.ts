import { describe, expect, it } from 'vitest';
import { createLibsqlClient, createSiteRag, expandQuery } from '../src/rag.ts';
import { KNOWLEDGE_MD_PATH } from '../src/knowledge-data.ts';
import fs from 'node:fs';

const SITE = 'https://club-t3-gym.vercel.app';

describe('RAG query expansion', () => {
  it('adds English domain terms for Hinglish questions', () => {
    const price = expandQuery('Membership kitne ka hai?');
    expect(price).toContain('membership');
    expect(price).toContain('1499');
    expect(expandQuery('Gym kaha par hai?')).toMatch(/Shree|Sector|Bokaro/);
    expect(expandQuery('Gym kitne baje khulta hai?')).toMatch(/6:00|9:30|sunday/i);
    expect(expandQuery('Refund kab milega?')).toContain('refund');
  });
  it('returns the normalized text unchanged when no expansion applies', () => {
    expect(expandQuery('  hello   there ')).toBe('hello there');
    expect(expandQuery('')).toBe('');
  });
});

describe('site knowledge RAG', () => {
  it('ingests the synced markdown and recalls grounded public facts only', async () => {
    const client = createLibsqlClient(':memory:');
    try {
      const rag = await createSiteRag({ knowledgeClient: client, siteUrl: SITE });
      expect(fs.existsSync(KNOWLEDGE_MD_PATH)).toBe(true);
      const chunks = await rag.ingest();
      expect(chunks).toBeGreaterThan(3);
      // Re-ingesting replaces the source rather than duplicating chunks.
      expect(await rag.ingest()).toBe(chunks);

      const price = (await rag.retrieve({ contactId: 'c1', query: 'Membership kitne ka hai?' })).join('\n');
      expect(price).toContain('1,499');
      expect(price).toContain('3,999');
      expect(price).toContain('11,999');

      const parking = (await rag.retrieve({ contactId: 'c1', query: 'Kya gym me parking hai?' })).join('\n');
      expect(parking).toMatch(/parking/i);
      expect(parking).toContain('086034 26251');

      const timings = (await rag.retrieve({ contactId: 'c1', query: 'gym timings sunday' })).join('\n');
      expect(timings).toMatch(/6:00 AM/);
      expect(timings).toMatch(/Sunday/);
    } finally {
      client.close();
    }
  });

  it('returns no snippets for an unrelated question (no hallucinated retrieval)', async () => {
    const client = createLibsqlClient(':memory:');
    try {
      const rag = await createSiteRag({ knowledgeClient: client, siteUrl: SITE });
      await rag.ingest();
      const snippets = await rag.retrieve({ contactId: 'c1', query: 'do you have a swimming pool?' });
      expect(snippets).toEqual([]);
    } finally {
      client.close();
    }
  });

  it('keeps the public-site URL in the synced markdown and does not contain admin/payment records', () => {
    const md = fs.readFileSync(KNOWLEDGE_MD_PATH, 'utf8');
    expect(md).toContain(`${SITE}/membership`);
    expect(md).not.toMatch(/\/admin\b|RAZORPAY_KEY_SECRET|SUPABASE_SERVICE_ROLE|FREEAI_API_KEY/i);
  });
});
