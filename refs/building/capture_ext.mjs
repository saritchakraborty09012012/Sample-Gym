// Capture the Club T3 GYM Maps gallery exterior photo at viewer size via CDP (reference-only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'real');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--lang=en-IN'] });
const ctx = await browser.newContext({
  viewport: { width: 1500, height: 1000 },
  locale: 'en-IN',
  timezoneId: 'Asia/Kolkata',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const log = [];
async function cdpShot(file) {
  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, file), Buffer.from(data, 'base64'));
    log.push({ shot: file, bytes: Buffer.from(data, 'base64').length });
    return true;
  } catch (e) {
    log.push({ shotFail: file, err: String(e.message).slice(0, 120) });
    return false;
  }
}
try {
  await page.goto('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Club T3 GYM | Sector 4 Branch Bokaro') + '&hl=en', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(5000);
  await page.getByRole('button', { name: /See photos/i }).first().click({ timeout: 5000 });
  await page.waitForTimeout(6000);
  await cdpShot('clubt3_gallery_cdp.png');
  // click exterior thumbnail (3rd in the first column)
  await page.mouse.click(100, 445);
  await page.waitForTimeout(8000);
  await cdpShot('clubt3_ext_viewer_cdp.png');

  const large = async () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('img'))
        .filter((i) => (i.naturalWidth || 0) >= 250)
        .map((i) => ({ src: i.currentSrc || i.src, w: i.naturalWidth, h: i.naturalHeight, alt: (i.alt || '').slice(0, 80) }))
        .slice(0, 15),
    );
  const first = await large();
  log.push({ step: 'viewer', imgs: first });

  // Also try all images (any size) with googleusercontent URLs
  const all = await page.evaluate(() =>
    Array.from(document.querySelectorAll('img')).map((i) => ({ src: (i.currentSrc || i.src || '').slice(0, 300), w: i.naturalWidth, h: i.naturalHeight })).filter((x) => /googleusercontent|ggpht|lh[0-9]/.test(x.src)).slice(0, 40),
  );
  log.push({ step: 'all', imgs: all });

  let n = 0;
  for (const im of [...first, ...all]) {
    if (!/googleusercontent|ggpht/.test(im.src)) continue;
    for (const url of [im.src.replace(/=[swh][0-9][^=]*.*$/, '=s0'), im.src]) {
      try {
        const r = await ctx.request.get(url, { timeout: 20000 });
        if (!r.ok()) continue;
        const buf = await r.body();
        if (buf.length < 15000) continue;
        const ct = r.headers()['content-type'] || 'image/jpeg';
        const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
        fs.writeFileSync(path.join(out, `clubt3_ext_${String(++n).padStart(2, '0')}.${ext}`), buf);
        log.push({ saved: n, bytes: buf.length, w: im.w, h: im.h });
        break;
      } catch (e) {
        log.push({ dlFail: String(e.message).slice(0, 100) });
      }
    }
  }
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
    await page.keyboard.press(key).catch(() => {});
    await page.waitForTimeout(4500);
    const imgs = await large();
    log.push({ after: key, top: imgs.slice(0, 3).map((x) => ({ w: x.w, h: x.h, src: x.src.slice(0, 200) })) });
    const big = imgs.find((x) => x.w >= 400);
    if (big) {
      for (const url of [big.src.replace(/=[swh][0-9][^=]*.*$/, '=s0'), big.src]) {
        try {
          const r = await ctx.request.get(url, { timeout: 20000 });
          if (!r.ok()) continue;
          const buf = await r.body();
          if (buf.length < 15000) continue;
          const ct = r.headers()['content-type'] || 'image/jpeg';
          const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
          fs.writeFileSync(path.join(out, `clubt3_nb_${String(++n).padStart(2, '0')}.${ext}`), buf);
          log.push({ savedNb: n, bytes: buf.length });
          break;
        } catch {
          /* ignore */
        }
      }
    }
  }
  await cdpShot('clubt3_last_cdp.png');
  console.log('done', n, 'saved');
} catch (e) {
  console.log('ERR', String(e.message || e).slice(0, 400));
} finally {
  fs.writeFileSync(path.join(out, 'clubt3_viewer_log.json'), JSON.stringify(log, null, 2));
  await browser.close();
}
