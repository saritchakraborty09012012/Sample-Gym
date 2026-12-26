// Reference-photo capture (research / parity-check ONLY — never shipped in public/).
// Opens Google Maps place photo galleries in an isolated Playwright Chromium profile,
// saves gallery screenshots + photo thumbnails under refs/building/real/.
// Usage: node refs/building/capture_refs.mjs [slug ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, 'real');
fs.mkdirSync(outDir, { recursive: true });

const TARGETS = [
  { slug: 'clubt3', query: 'Club T3 GYM | Sector 4 Branch Bokaro' },
  { slug: 'kisna', query: 'Kisna Diamond & Gold Jewellery Bokaro City Centre' },
  { slug: 'ipec', query: 'IPEC EDUSERV Bokaro City Centre' },
  { slug: 'ipem', query: 'IPEM FORUM FOR NEET Bokaro' },
];
const only = process.argv.slice(2);
const targets = only.length ? TARGETS.filter((t) => only.includes(t.slug)) : TARGETS;

const browser = await chromium.launch({
  channel: 'chrome', // installed Chrome with an isolated Playwright profile (never the user's profile)
  headless: true,
  args: ['--lang=en-IN', '--disable-blink-features=AutomationControlled'],
});
const context = await browser.newContext({
  viewport: { width: 1500, height: 1050 },
  locale: 'en-IN',
  timezoneId: 'Asia/Kolkata',
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
});

async function acceptConsent(page) {
  for (const rx of [/Accept all/i, /I agree/i, /Agree/i, /Accept & continue/i, /Reject all/i]) {
    try {
      const b = page.getByRole('button', { name: rx }).first();
      if (await b.isVisible({ timeout: 800 })) {
        await b.click({ timeout: 3000 });
        await page.waitForTimeout(1500);
        return true;
      }
    } catch {
      /* no consent dialog */
    }
  }
  return false;
}

async function collectImages(page) {
  return page.evaluate(() => {
    const out = [];
    for (const img of document.querySelectorAll('img')) {
      const src = img.currentSrc || img.src || '';
      if (!/googleusercontent|streetview|ggpht|lh[0-9]\.google/.test(src)) continue;
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (w < 90 || h < 60) continue;
      out.push({ src, w, h, alt: (img.alt || '').slice(0, 120) });
    }
    // dedupe by base url (strip size params)
    const seen = new Set();
    return out.filter((x) => {
      const k = x.src.split('=')[0];
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  });
}

const report = { capturedAt: new Date().toISOString(), targets: [] };

for (const t of targets) {
  const page = await context.newPage();
  const entry = { slug: t.slug, query: t.query, photos: [], errors: [] };
  try {
    await page.goto(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.query)}&hl=en`, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    });
    await page.waitForTimeout(5000);
    await acceptConsent(page);
    await page.waitForTimeout(1500);
    entry.url = page.url();
    entry.title = await page.title();
    try {
      entry.h1 = (await page.locator('h1').first().innerText({ timeout: 5000 })).trim();
    } catch {
      entry.h1 = null;
    }

    // try opening the photo gallery
    let opened = false;
    for (const rx of [/See photos/i, /^Photos?$/i, /All photos/i, /Photos & videos/i]) {
      try {
        const b = page.getByRole('button', { name: rx }).first();
        if (await b.isVisible({ timeout: 1500 })) {
          await b.click({ timeout: 4000 });
          opened = true;
          break;
        }
      } catch {
        /* try next */
      }
    }
    entry.openedPhotos = opened;
    await page.waitForTimeout(4500);
    await acceptConsent(page);
    await page.waitForTimeout(1000);

    await page.screenshot({ path: path.join(outDir, `${t.slug}_gallery.png`), timeout: 15000 }).catch((e) => {
      entry.errors.push('screenshot: ' + String(e.message).slice(0, 160));
    });
    entry.finalUrl = page.url();

    // scroll gallery to load thumbnails
    let imgs = [];
    for (let i = 0; i < 6; i++) {
      imgs = await collectImages(page).catch(() => imgs);
      if (imgs.length >= 24) break;
      await page.mouse.wheel(0, 900).catch(() => {});
      await page.waitForTimeout(1600);
    }
    entry.photos = imgs.map((x) => ({ w: x.w, h: x.h, alt: x.alt }));
    // download images (strip = parameters for larger source where possible)
    let saved = 0;
    for (const im of imgs) {
      if (saved >= 24) break;
      const candidates = [im.src.replace(/=[swh][0-9]+.*$/, '=s0'), im.src];
      for (const url of candidates) {
        try {
          const r = await context.request.get(url, { timeout: 15000 });
          if (!r.ok()) continue;
          const buf = await r.body();
          if (buf.length < 6000) continue;
          const ct = r.headers()['content-type'] || 'image/jpeg';
          const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
          const file = path.join(outDir, `${t.slug}_${String(saved + 1).padStart(2, '0')}.${ext}`);
          fs.writeFileSync(file, buf);
          saved += 1;
          break;
        } catch {
          /* next candidate */
        }
      }
    }
    entry.saved = saved;
  } catch (e) {
    entry.errors.push(String(e.message || e).slice(0, 300));
  }
  report.targets.push(entry);
  console.log(JSON.stringify({ slug: entry.slug, h1: entry.h1, opened: entry.openedPhotos, found: entry.photos.length, saved: entry.saved, errors: entry.errors }));
  await page.close().catch(() => {});
}

fs.writeFileSync(path.join(outDir, 'capture_report.json'), JSON.stringify(report, null, 2));
await browser.close();
