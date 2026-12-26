/**
 * Internal QA: open the home page in Chromium, scroll the 3D journey to given progress
 * values and screenshot the canvas. Also records console errors / failed requests.
 * Usage: node qa/tools/journey-shot.mjs [p1,p2,...] [outPrefix]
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
const outDir = path.join(root, 'qa', 'website');
fs.mkdirSync(outDir, { recursive: true });

const ps = (process.argv[2] || '0.35,0.38,0.42').split(',').map(Number).filter((n) => Number.isFinite(n));
const prefix = process.argv[3] || 'journey';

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
let log = '';
const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port), '-H', '127.0.0.1'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
child.stdout.on('data', (d) => (log = (log + d.toString()).slice(-8000)));
child.stderr.on('data', (d) => (log = (log + d.toString()).slice(-8000)));

async function waitHealth() {
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    if (child.exitCode !== null) throw new Error('dev exits: ' + log);
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error('timeout waiting dev');
}

let browser;
const report = { base, shots: [], errors: [], failedRequests: [] };
try {
  await waitHealth();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'en-IN' });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => report.errors.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('requestfailed', (r) => report.failedRequests.push({ url: r.url().slice(0, 180), err: r.failure()?.errorText || '' }));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);
  for (const p of ps) {
    const info = await page.evaluate((pp) => {
      const el = document.querySelector('section[aria-label="Club T3 GYM 3D journey"]');
      if (!el) return { error: 'no journey section' };
      const dist = Math.max(1, el.offsetHeight - window.innerHeight);
      const y = el.offsetTop + pp * dist;
      window.scrollTo(0, y);
      return { y, top: el.offsetTop, dist, height: el.offsetHeight };
    }, p);
    // wait for lazy stage model load + settle
    await page.waitForTimeout(p >= 0.3 && p < 0.44 ? 12000 : 4000);
    const canvas = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), visible: getComputedStyle(c.parentElement || c).opacity };
    });
    const file = path.join(outDir, `${prefix}-p${String(Math.round(p * 100)).padStart(3, '0')}.png`);
    await page.screenshot({ path: file });
    report.shots.push({ p, file: `qa/website/${path.basename(file)}`, info, canvas });
    console.log('shot', p, file, JSON.stringify(info), JSON.stringify(canvas));
  }
} catch (e) {
  report.errors.push('fatal: ' + String(e?.stack || e).slice(0, 1200));
  console.error(e);
} finally {
  try {
    await browser?.close();
  } catch {}
  try {
    if (child.exitCode === null) {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGTERM');
    }
  } catch {}
}
report.serverTail = log.slice(-2000);
fs.writeFileSync(path.join(outDir, `${prefix}-report.json`), JSON.stringify(report, null, 2));
console.log('errors', report.errors.length, 'failedRequests', report.failedRequests.length);
process.exit(report.errors.length === 0 && report.shots.length === ps.length ? 0 : 1);
