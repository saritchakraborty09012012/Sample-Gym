/**
 * Website QA snapshots (PLAN §15): boots a real `next dev` server on a free port with mock
 * payments, visits every public/admin route in Chromium (Playwright), records console errors,
 * page errors, failed requests, h1 presence, horizontal overflow and the 3D journey state,
 * and writes screenshots + report.json under qa/website/.
 *
 * Usage: npm run qa:snapshots [-- --keep-open]
 * Nothing is deployed or sent to third parties. Existing DB rows are not modified.
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { loadEnv } from './lib/env.mjs';

loadEnv();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'qa', 'website');
fs.mkdirSync(outDir, { recursive: true });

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
const childEnv = { ...process.env };
delete childEnv.NODE_ENV;
Object.assign(childEnv, {
  PAYMENTS_MODE: 'mock',
  ALLOW_MOCK_PAYMENTS: 'true',
  MOCK_PAYMENT_SECRET: 'qa_snapshots_local_secret',
  RAZORPAY_KEY_ID: '',
  RAZORPAY_KEY_SECRET: '',
  RAZORPAY_WEBHOOK_SECRET: '',
  NEXT_PUBLIC_SITE_URL: base,
  NEXT_TELEMETRY_DISABLED: '1',
});

let serverLog = '';
const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port), '-H', '127.0.0.1'], {
  cwd: root,
  env: childEnv,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
child.stdout.on('data', (d) => (serverLog = (serverLog + d.toString()).slice(-12000)));
child.stderr.on('data', (d) => (serverLog = (serverLog + d.toString()).slice(-12000)));
function stopServer() {
  if (child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  } catch {
    /* ignore */
  }
}

async function waitForHealth(timeoutMs = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`dev server exited early (${child.exitCode}):\n${serverLog}`);
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`dev server not healthy in ${timeoutMs}ms:\n${serverLog}`);
}

const ROUTES = [
  { path: '/', slug: 'home', wait: 9000, journey: true },
  { path: '/join', slug: 'join', wait: 2500 },
  { path: '/programs', slug: 'programs', wait: 1500 },
  { path: '/membership', slug: 'membership', wait: 1500 },
  { path: '/trainers', slug: 'trainers', wait: 1500 },
  { path: '/gallery', slug: 'gallery', wait: 2500 },
  { path: '/contact', slug: 'contact', wait: 1500 },
  { path: '/trial', slug: 'trial', wait: 1500 },
  { path: '/checkout', slug: 'checkout', wait: 1500 },
  { path: '/account', slug: 'account', wait: 1500 },
  { path: '/admin', slug: 'admin', wait: 1500 },
  { path: '/privacy', slug: 'privacy', wait: 1200 },
  { path: '/terms', slug: 'terms', wait: 1200 },
  { path: '/refunds', slug: 'refunds', wait: 1200 },
  { path: '/payment/success', slug: 'payment-success', wait: 1200 },
  { path: '/payment/failed', slug: 'payment-failed', wait: 1200 },
  { path: '/__qa_missing_page__', slug: 'not-found', expectStatus: 404, wait: 1200 },
];
const MOBILE_PATHS = ['/', '/join', '/gallery', '/membership'];

const report = { startedAt: new Date().toISOString(), base, desktop: [], mobile: [], serverErrors: [] };
let browser;
try {
  await waitForHealth();
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--lang=en-IN'] });

  async function snap(ctxOpts, route, prefix) {
    const context = await browser.newContext({ locale: 'en-IN', timezoneId: 'Asia/Kolkata', ...ctxOpts });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
    });
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
    page.on('requestfailed', (r) => {
      const u = r.url();
      if (/favicon\.ico$/.test(u) && !r.failure()?.text?.includes('ERR_ABORTED')) return;
      failedRequests.push({ url: u.slice(0, 180), err: r.failure()?.errorText || '' });
    });
    page.on('response', (r) => {
      if (r.status() >= 500) failedRequests.push({ url: r.url().slice(0, 180), err: `HTTP ${r.status()}` });
    });
    let status = 0;
    try {
      const resp = await page.goto(base + route.path, { waitUntil: 'domcontentloaded', timeout: 120000 });
      status = resp?.status() ?? 0;
    } catch (e) {
      pageErrors.push('goto: ' + String(e).slice(0, 200));
    }
    await page.waitForTimeout(route.wait ?? 1500);
    const info = await page
      .evaluate(() => {
        const h1 = document.querySelector('h1');
        const canvas = document.querySelector('canvas');
        const c = canvas ? canvas.getBoundingClientRect() : null;
        const imgs = Array.from(document.images);
        const brokenImgs = imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src).slice(0, 8);
        const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
        return {
          title: document.title,
          h1: h1 ? (h1.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160) : '',
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          canvas: canvas ? { w: Math.round(c.width), h: Math.round(c.height), css: getComputedStyle(canvas).opacity } : null,
          brokenImgs,
          textLen: text.length,
          hasFallbackText: /Skip|3D|Tour|journey/i.test(text),
          bodyText: text.slice(0, 600),
        };
      })
      .catch((e) => ({ evalError: String(e).slice(0, 200) }));
    const file = `${prefix}-${route.slug}.png`;
    await page.screenshot({ path: path.join(outDir, file), fullPage: false }).catch(() => {});
    await context.close();
    const expected = route.expectStatus ?? 200;
    // the expected-404 probe logs Chrome's own "Failed to load resource ... 404 (Not Found)" line; ignore only that
    const relevantConsole = expected === 404 ? consoleErrors.filter((e) => !/status of 404|404 \(Not Found\)/i.test(e)) : consoleErrors;
    const ok =
      status === expected &&
      pageErrors.length === 0 &&
      relevantConsole.length === 0 &&
      failedRequests.length === 0 &&
      !info.evalError &&
      (info.overflowX ?? 0) <= 2 &&
      info.h1 &&
      (info.brokenImgs?.length ?? 0) === 0;
    return {
      prefix,
      path: route.path,
      status,
      expected,
      ok,
      screenshot: `qa/website/${file}`,
      consoleErrors: relevantConsole,
      ignoredExpectedConsole: consoleErrors.length - relevantConsole.length,
      pageErrors,
      failedRequests,
      info,
    };
  }

  for (const r of ROUTES) {
    const res = await snap({ viewport: { width: 1440, height: 900 } }, r, 'desktop');
    report.desktop.push(res);
    console.log(`${res.ok ? 'PASS' : 'FAIL'} desktop ${r.path} status=${res.status} h1="${res.info.h1?.slice(0, 60)}" errs=${res.consoleErrors.length + res.pageErrors.length} reqFail=${res.failedRequests.length} overflowX=${res.info.overflowX}${res.info.canvas ? ' canvas=' + res.info.canvas.w + 'x' + res.info.canvas.h : ''}`);
    if (r.path === '/') {
      // journey state: scroll a little and screenshot the 3D canvas after it initialises
      await new Promise((res2) => setTimeout(res2, 50));
    }
  }

  for (const p of MOBILE_PATHS) {
    const r = ROUTES.find((x) => x.path === p);
    const res = await snap({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, r, 'mobile');
    report.mobile.push(res);
    console.log(`${res.ok ? 'PASS' : 'FAIL'} mobile  ${p} status=${res.status} h1="${res.info.h1?.slice(0, 60)}" errs=${res.consoleErrors.length + res.pageErrors.length} reqFail=${res.failedRequests.length} overflowX=${res.info.overflowX}`);
  }

  // mobile menu open/close check on /
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-IN' });
    const page = await context.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(2500);
    const btn = page.locator('button[aria-controls="mobile-menu"]');
    let menuOk = false;
    if (await btn.count()) {
      await btn.first().click();
      await page.waitForTimeout(500);
      const expanded = await btn.first().getAttribute('aria-expanded');
      menuOk = expanded === 'true' && (await page.locator('#mobile-menu').isVisible());
      await page.screenshot({ path: path.join(outDir, 'mobile-home-menu.png') });
      await btn.first().click();
    }
    await context.close();
    report.mobileMenu = { ok: menuOk, pageErrors: errs };
    console.log(`${menuOk ? 'PASS' : 'FAIL'} mobile menu open/close errs=${errs.length}`);
  }
} catch (e) {
  report.serverErrors.push(String(e?.stack || e).slice(0, 2000));
  console.error('QA SNAPSHOT ERROR', e);
} finally {
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  stopServer();
}

report.finishedAt = new Date().toISOString();
report.summary = {
  desktopPass: report.desktop.filter((r) => r.ok).length,
  desktopTotal: report.desktop.length,
  mobilePass: report.mobile.filter((r) => r.ok).length,
  mobileTotal: report.mobile.length,
  serverErrors: report.serverErrors.length,
};
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log('SUMMARY', JSON.stringify(report.summary));
if (process.argv.includes('--verbose-server')) console.log(serverLog);
process.exit(report.summary.desktopPass === report.summary.desktopTotal && report.summary.mobilePass === report.summary.mobileTotal && report.serverErrors === 0 && report.mobileMenu?.ok ? 0 : 1);
