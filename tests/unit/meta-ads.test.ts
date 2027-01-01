import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('Meta Ads / Pixel tracking readiness (D-054)', () => {
  it('adds the missing ViewContent pixel event via a route-change tracker', () => {
    const tracker = read('components/site/ViewContentTracker.tsx');
    expect(tracker).toContain("usePathname");
    expect(tracker).toContain("firePixel('ViewContent'");
    expect(tracker).toContain("newEventId()");
    expect(tracker).toContain('ViewContent');
    // It must be mounted in the root layout next to the MetaPixel.
    const layout = read('app/layout.tsx');
    expect(layout).toContain("import ViewContentTracker from '@/components/site/ViewContentTracker';");
    expect(layout).toMatch(/<ViewContentTracker\s*\/>/);
  });

  it('keeps ViewContent declared as a Meta event name for the CAPI helper', () => {
    const meta = read('lib/meta.ts');
    expect(meta).toMatch(/export type MetaEventName = 'ViewContent' \| 'Lead' \| 'Schedule' \| 'InitiateCheckout' \| 'Purchase'/);
  });

  it('lists every implemented pixel + CAPI event in the campaign kit', () => {
    const kit = read('marketing/META_ADS.md');
    for (const ev of ['PageView', 'ViewContent', 'Lead', 'Schedule', 'InitiateCheckout', 'Purchase']) {
      expect(kit, ev).toContain(ev);
    }
  });

  it('keeps the env var names blank in .env.example', () => {
    const env = read('.env.example');
    for (const name of ['NEXT_PUBLIC_META_PIXEL_ID', 'META_CAPI_ACCESS_TOKEN', 'META_CAPI_TEST_EVENT_CODE']) {
      const line = env.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
      expect(line, name).toBe(`${name}=`);
    }
  });

  it('documents the blank Meta requirements (pixel, CAPI, ad account) in BLANK_FIELDS and the kit', () => {
    const blanks = read('BLANK_FIELDS.md');
    expect(blanks).toContain('Meta Pixel ID + Conversions API token');
    expect(blanks).toContain('Meta ad account & campaign approval');
    const kit = read('marketing/META_ADS.md');
    expect(kit).toContain('Pixel ID | _BLANK_');
    expect(kit).toContain('Conversions API access token + dataset ID | _BLANK_');
  });
});
