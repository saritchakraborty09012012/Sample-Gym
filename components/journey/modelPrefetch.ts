import { MODELS } from '@/lib/site';

/**
 * D-039 3D journey prefetch queue.
 *
 * The journey GLBs are downloaded in story order the moment the browser is eligible for 3D
 * (WebGL + no reduced motion + no data saver) — while the page's JS is still hydrating and the
 * three.js canvas chunk is still downloading. The first model is even started from an inline
 * bootstrap script in `app/(site)/page.tsx` during HTML parse. This module has no three.js
 * dependency so it can be imported by `Journey.tsx` without pulling the WebGL bundle into the
 * initial chunk.
 *
 * `prefetchModel` is the only path that transfers model bytes from the network: the prefetch
 * `fetch()` writes the response into the HTTP cache (served `immutable`), and `JourneyCanvas`
 * waits for that fetch to land before handing the URL to GLTFLoader, which then reads the same
 * bytes back from the cache instead of downloading them again (verified: 1 network response per
 * model). If a fetch fails, the URL is marked settled anyway and GLTFLoader retries it when the
 * scene layer actually needs it.
 */

export type WarmGroup = 'mansion' | 'stairs' | 'base' | 'equip';

export type QueueItem = { url: string; group: WarmGroup; last?: boolean };

/** Story order: Shree Mansion (p≈0.30) → stairs (0.45) → interior shell (0.59) → equipment (0.62). */
export const MODEL_QUEUE: readonly QueueItem[] = [
  { url: MODELS.mansion, group: 'mansion', last: true },
  { url: MODELS.stair, group: 'stairs', last: true },
  { url: MODELS.shell, group: 'base' },
  { url: MODELS.floor, group: 'base' },
  { url: MODELS.lights, group: 'base' },
  { url: MODELS.fans, group: 'base' },
  { url: MODELS.turf, group: 'base' },
  { url: MODELS.signage, group: 'base' },
  { url: MODELS.artwork, group: 'base', last: true },
  { url: MODELS.treadmill, group: 'equip' },
  { url: MODELS.spinbike, group: 'equip' },
  { url: MODELS.rower, group: 'equip' },
  { url: MODELS.bench, group: 'equip' },
  { url: MODELS.squatrack, group: 'equip' },
  { url: MODELS.cable, group: 'equip' },
  { url: MODELS.yoga, group: 'equip', last: true },
];

const pending = new Map<string, Promise<void>>();
const settled = new Set<string>();
let queueStarted = false;

export function isModelPrefetched(url: string) {
  return settled.has(url);
}

/** Download one model into the HTTP cache (idempotent). Always resolves; failures are retried by GLTFLoader. */
export function prefetchModel(url: string): Promise<void> {
  const existing = pending.get(url);
  if (existing) return existing;
  const task = (async () => {
    try {
      // Low priority: the models must never delay the page's JS/CSS, fonts or hero images on a slow link.
      const res = await fetch(url, { priority: 'low' });
      if (res.ok) await res.arrayBuffer();
    } catch {
      /* offline / aborted: GLTFLoader will make its own attempt when the layer mounts */
    } finally {
      settled.add(url);
    }
  })();
  pending.set(url, task);
  return task;
}

/** Start the sequential story-order download queue (idempotent). */
export function prefetchJourneyModels() {
  if (queueStarted) return;
  queueStarted = true;
  void (async () => {
    for (const item of MODEL_QUEUE) await prefetchModel(item.url);
  })();
}
