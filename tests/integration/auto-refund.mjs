/**
 * D-056 integration check: automatic refund safeguard for stuck captured payments.
 *
 * Runs against a real Next dev server on a free port with MOCK payments enabled and the real
 * configured Supabase/Postgres database. Needs only DATABASE_URL (and the public Supabase keys are
 * not required). Every row it creates is removed in the cleanup step.
 *
 * Usage: node tests/integration/auto-refund.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { loadEnv } from '../../scripts/lib/env.mjs';

loadEnv();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.chdir(root);
const dbUrl = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL (or DIRECT_DATABASE_URL) is not set.');
  process.exit(1);
}

const runId = Math.random().toString(36).slice(2, 8);
const MOCK_SECRET = `ar_mock_secret_${runId}`;
const PLAN_SLUG = `itest-ar-${runId}`;
const PLAN_PRICE = 999;
const NAME = 'ITest AutoRefund';
const PHONE = '9876500009';
const EMAIL = 'itest.autorefund@example.com';
const startedAt = new Date().toISOString();

const sql = postgres(dbUrl, { max: 2, prepare: false, ssl: 'require', connect_timeout: 20 });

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
  MOCK_PAYMENT_SECRET: MOCK_SECRET,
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
child.stdout.on('data', (d) => (serverLog = (serverLog + d.toString()).slice(-8000)));
child.stderr.on('data', (d) => (serverLog = (serverLog + d.toString()).slice(-8000)));

function stopServer() {
  if (child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  } catch {
    /* ignore */
  }
}

async function waitForHealth(timeoutMs = 120000) {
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
  throw new Error(`dev server did not become healthy:\n${serverLog}`);
}

async function call(method, p, body) {
  const res = await fetch(base + p, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

let planId = null;
const membershipIds = [];
const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err });
    console.log(`  FAIL  ${name}\n        ${String(err?.message || err).split('\n').join('\n        ')}`);
  }
}

async function checkout(label) {
  const r = await call('POST', '/api/checkout', {
    plan_slug: PLAN_SLUG,
    name: `${NAME} ${label}`,
    phone: PHONE,
    email: EMAIL,
    consent: true,
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.mode, 'mock');
  membershipIds.push(r.data.membership_id);
  return r.data;
}

async function cleanup() {
  try {
    const mids = membershipIds.length ? membershipIds : [];
    const payRows = await sql`
      select p.id::text as id from public.payments p
      where p.membership_id = any(${mids}::uuid[])
         or p.membership_id in (select id from public.memberships where plan_id = ${planId} or (created_at >= ${startedAt} and member_email = ${EMAIL}))`;
    for (const row of payRows) {
      await sql`delete from public.audit_logs where created_at >= ${startedAt} and entity_id = ${row.id}`;
    }
    if (planId) await sql`delete from public.payments where membership_id in (select id from public.memberships where plan_id = ${planId} or (created_at >= ${startedAt} and member_email = ${EMAIL}))`;
    for (const id of membershipIds) await sql`delete from public.memberships where id = ${id}`;
    if (planId) {
      await sql`delete from public.memberships where plan_id = ${planId}`;
      await sql`delete from public.membership_plans where id = ${planId}`;
    }
    await sql`delete from public.leads where created_at >= ${startedAt} and name like ${NAME + '%'} and phone = ${PHONE}`;
  } catch (err) {
    console.error('Cleanup warning:', err.message);
  }
}

let exitCode = 1;
try {
  await waitForHealth();
  const rows = await sql`
    insert into public.membership_plans
      (slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, auto_renew, active, terms_status, sort_order)
    values (${PLAN_SLUG}, 'Integration AutoRefund Plan (temp)', 'Temporary plan for the auto-refund check.', 1, ${PLAN_PRICE}, 0,
      ${sql.json(['Auto refund check feature'])}, false, null, false, true, 'VERIFIED', 999)
    returning id`;
  planId = rows[0].id;

  await test('closed membership: capture is auto-refunded, membership stays cancelled, replay is safe', async () => {
    const co = await checkout('Closed');
    await sql`update public.memberships set status = 'cancelled', cancelled_at = now(), updated_at = now() where id = ${co.membership_id}`;
    const v = await call('POST', '/api/payments/verify', {
      razorpay_order_id: co.order_id,
      razorpay_payment_id: co.mock.payment_id,
      razorpay_signature: co.mock.signature,
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.ok, true);
    assert.equal(v.data.status, 'refunded');
    assert.equal(v.data.refunded, true);
    assert.equal(v.data.duplicate, false);
    assert.equal(v.data.event_id, null);

    const p = await sql`select status, refund_reason, refund_amount_paise, refund_id, refunded_at, refund_attempts, refund_needs_manual from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p.length, 1);
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_reason, 'membership_closed');
    assert.equal(Number(p[0].refund_amount_paise), PLAN_PRICE * 100);
    assert.match(p[0].refund_id, /^auto_refund_/);
    assert.ok(p[0].refunded_at);
    assert.equal(p[0].refund_attempts, 1);
    assert.equal(p[0].refund_needs_manual, false);

    const m = await sql`select status, start_date, expiry_date from public.memberships where id = ${co.membership_id}`;
    assert.equal(m[0].status, 'cancelled');
    assert.equal(m[0].start_date, null);
    assert.equal(m[0].expiry_date, null);

    const again = await call('POST', '/api/payments/verify', {
      razorpay_order_id: co.order_id,
      razorpay_payment_id: co.mock.payment_id,
      razorpay_signature: co.mock.signature,
    });
    assert.equal(again.status, 200, JSON.stringify(again.data));
    assert.equal(again.data.ok, true);
    assert.equal(again.data.status, 'refunded');
    assert.equal(again.data.event_id, null);
    const p2 = await sql`select status, refund_id from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p2[0].refund_id, p[0].refund_id, 'replay must not issue a second refund');

    const st = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(co.order_id)}`);
    assert.equal(st.status, 200);
    assert.equal(st.data.payment_status, 'refunded');
    assert.equal(st.data.membership_status, 'cancelled');
  });

  await test('missing plan: capture is auto-refunded and the membership stays pending (no benefit)', async () => {
    const co = await checkout('NoPlan');
    await sql`update public.memberships set plan_id = null where id = ${co.membership_id}`;
    await sql`update public.payments set plan_id = null where razorpay_order_id = ${co.order_id}`;
    const v = await call('POST', '/api/payments/verify', {
      razorpay_order_id: co.order_id,
      razorpay_payment_id: co.mock.payment_id,
      razorpay_signature: co.mock.signature,
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.ok, true);
    assert.equal(v.data.status, 'refunded');
    assert.equal(v.data.event_id, null);
    const p = await sql`select status, refund_reason, refund_amount_paise from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_reason, 'plan_missing');
    assert.equal(Number(p[0].refund_amount_paise), PLAN_PRICE * 100);
    const m = await sql`select status, start_date, expiry_date from public.memberships where id = ${co.membership_id}`;
    assert.equal(m[0].status, 'pending_payment');
    assert.equal(m[0].start_date, null);
    assert.equal(m[0].expiry_date, null);
  });

  await test('queued amount-mismatch refund: status page completes it, late verify never applies it', async () => {
    const co = await checkout('Queued');
    const capturedPaise = PLAN_PRICE * 100 - 100;
    await sql`
      update public.payments set
        status = 'refund_pending',
        razorpay_payment_id = ${co.mock.payment_id},
        refund_reason = 'amount_mismatch',
        refund_amount_paise = ${capturedPaise},
        refund_requested_at = now()
      where razorpay_order_id = ${co.order_id}`;
    // While it is queued (before any worker ran) the public page shows refund in progress and no payment ref.
    const before = await sql`select status, membership_status from (
      select p.status, m.status as membership_status from public.payments p left join public.memberships m on m.id = p.membership_id
      where p.razorpay_order_id = ${co.order_id}) x`;
    assert.equal(before[0].status, 'refund_pending');
    const st = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(co.order_id)}`);
    assert.equal(st.status, 200, JSON.stringify(st.data));
    assert.equal(st.data.payment_status, 'refunded');
    assert.equal(st.data.membership_status, 'pending_payment');
    assert.equal(st.data.payment_method, null);
    assert.equal(st.data.payment_reference, null);
    const p = await sql`select status, refund_reason, refund_amount_paise, refund_id, refund_attempts from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_reason, 'amount_mismatch');
    assert.equal(Number(p[0].refund_amount_paise), capturedPaise, 'refund must be the gateway-captured amount, not the order price');
    assert.match(p[0].refund_id, /^auto_refund_/);
    assert.equal(p[0].refund_attempts, 1);

    // A late verify must NOT activate the pending membership for the already refunded payment.
    const v = await call('POST', '/api/payments/verify', {
      razorpay_order_id: co.order_id,
      razorpay_payment_id: co.mock.payment_id,
      razorpay_signature: co.mock.signature,
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.ok, true);
    assert.equal(v.data.status, 'refunded');
    assert.equal(v.data.event_id, null);
    const m = await sql`select status, start_date, expiry_date from public.memberships where id = ${co.membership_id}`;
    assert.equal(m[0].status, 'pending_payment');
    assert.equal(m[0].start_date, null);
    assert.equal(m[0].expiry_date, null);
    const p2 = await sql`select status, refund_reason, refund_attempts from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p2[0].status, 'refunded');
    assert.equal(p2[0].refund_reason, 'amount_mismatch');
    assert.equal(p2[0].refund_attempts, 1, 'late verify must not queue/refund again');
  });

  await test('manual-flagged refund row is not retried automatically by the status page', async () => {
    const co = await checkout('Manual');
    const capturedPaise = PLAN_PRICE * 100;
    await sql`
      update public.payments set
        status = 'refund_pending',
        razorpay_payment_id = ${co.mock.payment_id},
        refund_reason = 'membership_closed',
        refund_amount_paise = ${capturedPaise},
        refund_requested_at = now(),
        refund_needs_manual = true,
        refund_last_error = 'partial_refund_exists'
      where razorpay_order_id = ${co.order_id}`;
    const st = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(co.order_id)}`);
    assert.equal(st.status, 200, JSON.stringify(st.data));
    assert.equal(st.data.payment_status, 'refund_pending');
    const p = await sql`select status, refund_id, refund_attempts, refund_needs_manual from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p[0].status, 'refund_pending');
    assert.equal(p[0].refund_id, null);
    assert.equal(p[0].refund_attempts, 0);
    assert.equal(p[0].refund_needs_manual, true);
  });

  await test('a failed capture (bad signature) never queues a refund', async () => {
    const co = await checkout('BadSig');
    const v = await call('POST', '/api/payments/verify', {
      razorpay_order_id: co.order_id,
      razorpay_payment_id: co.mock.payment_id,
      razorpay_signature: '0'.repeat(64),
    });
    assert.equal(v.status, 400);
    const p = await sql`select status, refund_reason, refund_requested_at from public.payments where razorpay_order_id = ${co.order_id}`;
    assert.equal(p[0].status, 'created');
    assert.equal(p[0].refund_reason, null);
    assert.equal(p[0].refund_requested_at, null);
  });
} catch (err) {
  console.error('\nFATAL:', err?.stack || err);
  console.error('\n--- server log (tail) ---\n' + serverLog.slice(-3000));
} finally {
  await cleanup();
  stopServer();
  await sql.end({ timeout: 5 }).catch(() => {});
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\nAuto-refund results: ${passed} passed, ${failed} failed, total ${results.length}`);
  exitCode = failed === 0 && results.length > 0 ? 0 : 1;
}
process.exitCode = exitCode;
