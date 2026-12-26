/**
 * Internal QA: mobile (phone) screenshots for every public route, the home page sections,
 * the mobile menu, and the 3D journey at several scroll progress values + explore mode.
 * Boots `next dev` on a free port (or `next start` against the existing production build when
 * QA_MOBILE_SERVER=start — use this when free commit memory is too low for Turbopack), runs
 * headless Chrome at 390x844 (phone viewport, touch), and writes PNGs + report.json to
 * qa/website/mobile/.
 *
 * Usage: node qa/tools/mobile-shots.mjs [routes|journey|home|menu|explore|all] [progress csv]
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { loadEnv } from '../../scripts/lib/env.mjs';

loadEnv();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'qa', 'website', 'mobile');
fs.mkdirSync(outDir, { recursive: true });

const what = process.argv[2] || 'all';
const want = (...names) => what === 'all' || names.includes(what);
const ps = (process.argv[3] || '0.3,0.345,0.375,0.405,0.42,0.5,0.56,0.63,0.7,0.765,0.81,0.865,0.89,0.92,0.96,1')
  .split(',')
  .map(Number)
  .filter((n) => Number.isFinite(n));

const ROUTES = [
  ['/', 'home', 7000],
  ['/join', 'join', 4500],
  ['/programs', 'programs', 3000],
  ['/membership', 'membership', 3000],
  ['/trainers', 'trainers', 3000],
  ['/gallery', 'gallery', 3500],
  ['/contact', 'contact', 4500],
  ['/trial', 'trial', 3000],
  ['/checkout', 'checkout', 3000],
  ['/account', 'account', 3000],
  ['/admin', 'admin', 3000],
  ['/privacy', 'privacy', 2500],
  ['/terms', 'terms', 2500],
  ['/refunds', 'refunds', 2500],
  ['/payment/success', 'payment-success', 2500],
  ['/payment/failed', 'payment-failed', 2500],
];

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const env = { ...process.env };
delete env.NODE_ENV;
Object.assign(env, { NEXT_PUBLIC_SITE_URL: base, NEXT_TELEMETRY_DISABLED: '1', PAYMENTS_MODE: 'mock', ALLOW_MOCK_PAYMENTS: 'true' });
const serverMode = process.env.QA_MOBILE_SERVER === 'start' ? 'start' : 'dev';
let log = '';
const child = spawn(process.execPath, [nextBin, serverMode, '-p', String(port), '-H', '127.0.0.1'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
child.stdout.on('data', (d) => (log = (log + d.toString()).slice(-8000)));
child.stderr.on('data', (d) => (log = (log + d.toString()).slice(-8000)));

async function waitHealth() {
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    if (child.exitCode !== null) throw new Error('dev exits: ' + log);
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error('timeout waiting dev');
}

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const h = document.documentElement.scrollHeight;
    for (let y = 0; y < h; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 110));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 250));
  });
}

let browser;
const report = { base, viewport: { width: 390, height: 844 }, routes: [], journey: [], home: [], explore: [], errors: [], failedRequests: [] };
try {
  await waitHealth();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'en-IN',
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => report.errors.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('requestfailed', (r) => report.failedRequests.push({ url: r.url().slice(0, 180), err: r.failure()?.errorText || '' }));

  if (want('routes')) {
    for (const [route, slug, wait] of ROUTES) {
      const errBefore = report.errors.length;
      const failBefore = report.failedRequests.length;
      let status = 0;
      try {
        const resp = await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 120000 });
        status = resp?.status() ?? 0;
      } catch (e) {
        report.errors.push(`${route}: goto ${String(e).slice(0, 200)}`);
      }
      await page.waitForTimeout(wait);
      await scrollThrough(page);
      await page.waitForTimeout(450);
      const info = await page.evaluate(() => {
        const h1 = document.querySelector('h1');
        const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
        const imgs = Array.from(document.images);
        const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')).slice(0, 6);
        const wide = [];
        for (const el of Array.from(document.querySelectorAll('body *'))) {
          const cs = getComputedStyle(el);
          if (cs.position === 'absolute' || cs.position === 'fixed') continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.right > window.innerWidth + 2 && r.height > 4) {
            wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)}`);
            if (wide.length >= 4) break;
          }
        }
        const html = document.documentElement;
        return {
          title: document.title,
          h1: h1 ? (h1.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140) : '',
          overflowX: html.scrollWidth - window.innerWidth,
          pageHeight: html.scrollHeight,
          textLen: text.length,
          brokenImgs: broken,
          wide,
          hasFallbackText: /Skip|3D|Tour|journey/i.test(text),
          bodyStart: text.slice(0, 160),
        };
      });
      await page.screenshot({ path: path.join(outDir, `vp-${slug}.png`) });
      await page.screenshot({ path: path.join(outDir, `full-${slug}.png`), fullPage: true });
      report.routes.push({
        route,
        slug,
        status,
        info,
        vpFile: `qa/website/mobile/vp-${slug}.png`,
        fullFile: `qa/website/mobile/full-${slug}.png`,
        consoleErrors: report.errors.slice(errBefore),
        failedRequests: report.failedRequests.slice(failBefore),
      });
      console.log(
        `ROUTE ${route} status=${status} h1="${info.h1.slice(0, 42)}" overflowX=${info.overflowX} height=${info.pageHeight} broken=${info.brokenImgs.length} wide=${info.wide.length} errs=${report.errors.length - errBefore} failReq=${report.failedRequests.length - failBefore}`,
      );
    }
  }

  if (want('journey')) {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(7000);
    for (const p of ps) {
      const errBefore = report.errors.length;
      const info = await page.evaluate((pp) => {
        const el = document.querySelector('section[aria-label="Club T3 GYM 3D journey"]');
        if (!el) return { error: 'no journey section' };
        const dist = Math.max(1, el.offsetHeight - window.innerHeight);
        const y = el.getBoundingClientRect().top + window.scrollY + pp * dist + 4;
        window.scrollTo(0, y);
        return { y, dist, height: el.offsetHeight };
      }, p);
      await page.waitForTimeout(p >= 0.3 && p < 0.62 ? 9000 : 3600);
      const state = await page.evaluate(() => {
        const c = document.querySelector('#journey canvas');
        const title = document.querySelector('#journey h1, #journey h2');
        const kicker = document.querySelector('#journey .kicker');
        const zone = document.querySelector('#journey [role="group"][aria-label="Choose a zone"]');
        const ctrl = Array.from(document.querySelectorAll('#journey button[aria-label], #journey a[aria-label]')).map((b) => {
          const r = b.getBoundingClientRect();
          return { label: b.getAttribute('aria-label'), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        });
        return {
          canvas: c ? { w: Math.round(c.getBoundingClientRect().width), h: Math.round(c.getBoundingClientRect().height) } : null,
          title: title ? title.innerText.replace(/\s+/g, ' ').trim() : '',
          headingTag: title ? title.tagName : '',
          kicker: kicker ? kicker.innerText.replace(/\s+/g, ' ').trim() : '',
          exploreOpen: Boolean(zone),
          ctrl,
        };
      });
      const name = `journey-${String(Math.round(p * 100)).padStart(3, '0')}.png`;
      await page.screenshot({ path: path.join(outDir, name) });
      report.journey.push({ p, info, state, file: `qa/website/mobile/${name}`, consoleErrors: report.errors.slice(errBefore) });
      console.log(`JOURNEY p=${p} kicker="${state.kicker}" <${state.headingTag}>="${state.title.slice(0, 36)}" canvas=${JSON.stringify(state.canvas)}`);
    }
  }

  if (want('home')) {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(6500);
    const kids = await page.evaluate(() => Array.from(document.querySelectorAll('main > *')).map((el) => ({ tag: el.tagName.toLowerCase(), id: el.id, cls: String(el.className).slice(0, 70), h: el.offsetHeight })));
    for (let i = 1; i < kids.length; i += 1) {
      const handle = page.locator('main > *').nth(i);
      await handle.evaluate(async (el) => {
        const top = el.getBoundingClientRect().top + window.scrollY;
        const h = el.offsetHeight;
        for (let y = 0; y < h; y += 380) {
          window.scrollTo(0, top + y);
          await new Promise((r) => setTimeout(r, 100));
        }
        for (let y = h; y >= 0; y -= 380) {
          window.scrollTo(0, top + y);
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, top - 70);
        await new Promise((r) => setTimeout(r, 350));
      });
      await page.waitForTimeout(650);
      const name = `home-${String(i).padStart(2, '0')}.png`;
      await page.screenshot({ path: path.join(outDir, name) });
      let elFile = null;
      if (kids[i].h <= 3400) {
        elFile = `qa/website/mobile/home-${String(i).padStart(2, '0')}-el.png`;
        await handle.screenshot({ path: path.join(outDir, `home-${String(i).padStart(2, '0')}-el.png`) }).catch(() => {});
      }
      report.home.push({ i, ...kids[i], vpFile: `qa/website/mobile/${name}`, elFile });
      console.log(`HOME #${i} <${kids[i].tag}> id=${kids[i].id} h=${kids[i].h} -> ${name}`);
    }
  }

  if (want('menu')) {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(3000);
    const btn = page.locator('button[aria-controls="mobile-menu"]');
    await btn.click();
    await page.waitForTimeout(600);
    const opened = await page.evaluate(() => {
      const m = document.querySelector('#mobile-menu');
      const hdr = document.querySelector('header');
      const links = m ? Array.from(m.querySelectorAll('a')).map((a) => ({ text: a.innerText.replace(/\s+/g, ' ').trim().slice(0, 40), h: Math.round(a.getBoundingClientRect().height) })) : [];
      return { visible: m ? getComputedStyle(m).display !== 'none' : false, links, headerH: hdr ? Math.round(hdr.getBoundingClientRect().height) : 0, menuScrollH: m ? m.scrollHeight : 0, menuClientH: m ? m.clientHeight : 0, bodyOverflow: document.body.style.overflow };
    });
    await page.screenshot({ path: path.join(outDir, 'menu-open.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const closed = await page.evaluate(() => !document.querySelector('#mobile-menu') && document.body.style.overflow === '');
    report.menu = { opened, closed };
    console.log(`MENU visible=${opened.visible} links=${opened.links.length} headerH=${opened.headerH} menuH=${opened.menuScrollH}/${opened.menuClientH} closedByEsc=${closed} firstLinkH=${opened.links[0]?.h}`);
  }

  if (want('explore')) {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(7000);
    const exploreBtn = page.locator('#journey button[aria-label="Explore the floor"]');
    await exploreBtn.click();
    await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(outDir, 'explore-default.png') });
    const chips = page.locator('#journey [role="group"][aria-label="Choose a zone"] button');
    const n = await chips.count();
    for (let i = 0; i < n; i += 1) {
      const label = (await chips.nth(i).innerText()).trim();
      await chips.nth(i).click();
      await page.waitForTimeout(2200);
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await page.screenshot({ path: path.join(outDir, `explore-${slug}.png`) });
      report.explore.push({ label, file: `qa/website/mobile/explore-${slug}.png` });
    }
    const overlays = await page.evaluate(() => {
      const sky = document.querySelector('#journey .will-change-transform');
      return { skyOpacity: sky ? getComputedStyle(sky).opacity : null, skyVisibility: sky ? getComputedStyle(sky).visibility : null };
    });
    await page.locator('#journey button[aria-label="Exit explore mode"]').click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(outDir, 'explore-exited.png') });
    report.exploreOverlays = overlays;
    console.log(`EXPLORE zones=${n} sky=${JSON.stringify(overlays)}`);
  }
} catch (e) {
  report.errors.push('fatal: ' + String(e?.stack || e).slice(0, 1200));
  console.error(e);
} finally {
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  try {
    if (child.exitCode === null) {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGTERM');
    }
  } catch {
    /* ignore */
  }
}
report.serverTail = log.slice(-2000);
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
const appErrors = report.errors.filter((e) => !/TimeoutNegativeWarning/.test(e));
console.log('errors', report.errors.length, 'appErrors', appErrors.length, 'failedRequests', report.failedRequests.length);
process.exit(appErrors.length === 0 && report.failedRequests.length === 0 ? 0 : 1);
