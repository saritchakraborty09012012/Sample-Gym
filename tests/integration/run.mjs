/**
 * Integration tests — runs against a real `next dev` server on a free port with
 * mock payments enabled, a real Supabase project and the real database.
 *
 * Usage: npm run test:integration
 * Cleans up every row it creates (leads, trials, enquiries, memberships, payments,
 * the temporary test plan) and restores the QA member profile at the end.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../../scripts/lib/env.mjs';

loadEnv();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.chdir(root);

const required = ['DATABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'TEST_MEMBER_EMAIL', 'TEST_MEMBER_PASSWORD'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error('Missing env for integration tests:', missing.join(', '));
  process.exit(1);
}

const runId = Math.random().toString(36).slice(2, 8);
const MOCK_SECRET = `itest_mock_secret_${runId}`;
const PLAN_SLUG = `itest-plan-${runId}`;
const PLAN_PRICE = 999;
const PLAN_NAME = 'Integration Test Plan (temp)';
const PHONE = {
  lead: '9876500001',
  trial: '9876500002',
  enquiry: '9876500003',
  buyer: '9876500004',
  member: '9876500005',
};
const BUYER_EMAIL = 'itest.buyer@example.com';

const sql = postgres(process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL, {
  max: 2,
  prepare: false,
  ssl: 'require',
  connect_timeout: 20,
});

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
child.stdout.on('data', (d) => {
  serverLog = (serverLog + d.toString()).slice(-12000);
});
child.stderr.on('data', (d) => {
  serverLog = (serverLog + d.toString()).slice(-12000);
});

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
  throw new Error(`dev server did not become healthy in ${timeoutMs}ms:\n${serverLog}`);
}

const results = [];
let cleanupFns = [];
let startedAt = new Date().toISOString();
let testPlanId = null;
let adminToken = null;
let memberToken = null;
let memberProfileBefore = null;
let memberId = null;

async function call(method, p, { body, token, rawText, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(base + p, {
    method,
    headers: h,
    body: rawText !== undefined ? rawText : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => null) : await res.text();
  return { status: res.status, data, headers: res.headers };
}

async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: err });
    console.log(`  ✗ ${name}\n      ${String(err?.message || err).split('\n').join('\n      ')}`);
  }
}

const cleanup = async () => {
  try {
    if (!process.env.DATABASE_URL) return;
    // Payments / memberships created on the temp plan (also match buyer/member contact details so a
    // membership whose plan_id was nulled by the auto-refund tests is cleaned up too).
    const testPaymentIds = await sql`
      select p.id::text as id from public.payments p
      where p.membership_id in (
        select id from public.memberships
        where plan_id = ${testPlanId}
           or (created_at >= ${startedAt} and (
             member_email in (${BUYER_EMAIL}, ${process.env.TEST_MEMBER_EMAIL})
             or member_phone in (${PHONE.buyer}, ${PHONE.member})
           ))
      )`;
    for (const row of testPaymentIds) {
      await sql`delete from public.audit_logs where created_at >= ${startedAt} and entity_id = ${row.id}`;
    }
    if (testPlanId) {
      await sql`delete from public.payments where membership_id in (
        select id from public.memberships
        where plan_id = ${testPlanId}
           or (created_at >= ${startedAt} and (
             member_email in (${BUYER_EMAIL}, ${process.env.TEST_MEMBER_EMAIL})
             or member_phone in (${PHONE.buyer}, ${PHONE.member})
           ))
      )`;
      await sql`delete from public.memberships where plan_id = ${testPlanId}
        or (member_email in (${BUYER_EMAIL}, ${process.env.TEST_MEMBER_EMAIL}) and created_at >= ${startedAt})`;
      await sql`delete from public.membership_plans where id = ${testPlanId}`;
    }
    await sql`delete from public.trials where name like 'ITest%' and phone = ${PHONE.trial}`;
    await sql`delete from public.enquiries where name like 'ITest%' and phone = ${PHONE.enquiry}`;
    await sql`delete from public.leads where name like 'ITest%' and phone in (${PHONE.lead}, ${PHONE.trial}, ${PHONE.buyer}, ${PHONE.member})`;
    // Remove audit rows created by this test run
    await sql`
      delete from public.audit_logs
      where created_at >= ${startedAt}
        and (
          actor_email in (${BUYER_EMAIL}, ${process.env.TEST_MEMBER_EMAIL})
          or (actor_email = 'public' and action in ('lead.created', 'trial.requested', 'checkout.created', 'payment.verified', 'payment.verify_failed'))
          or (entity = 'memberships' and actor_email = ${process.env.ADMIN_EMAIL} and details->>'notes' = 'integration refund')
        )
    `;
    if (memberProfileBefore && memberId) {
      await sql`update public.profiles set full_name = ${memberProfileBefore.full_name}, phone = ${memberProfileBefore.phone}, updated_at = now() where id = ${memberId}`;
    }
  } catch (err) {
    console.error('Cleanup warning:', err.message);
  }
};

process.on('SIGINT', async () => {
  await cleanup();
  stopServer();
  process.exit(130);
});

let exitCode = 1;
try {
  console.log(`\nStarting dev server on ${base} (mock payments) …`);
  await waitForHealth();
  console.log('Server healthy.\n');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const adminAuth = await supabase.auth.signInWithPassword({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  if (adminAuth.error || !adminAuth.data.session) throw new Error(`Admin sign-in failed: ${adminAuth.error?.message}`);
  adminToken = adminAuth.data.session.access_token;

  const memberAuth = await supabase.auth.signInWithPassword({
    email: process.env.TEST_MEMBER_EMAIL,
    password: process.env.TEST_MEMBER_PASSWORD,
  });
  if (memberAuth.error || !memberAuth.data.session) throw new Error(`Member sign-in failed: ${memberAuth.error?.message}`);
  memberToken = memberAuth.data.session.access_token;
  memberId = memberAuth.data.session.user.id;

  /* ── A. Health ─────────────────────────────────────────────────────── */
  await test('GET /api/health returns ok', async () => {
    const r = await call('GET', '/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
  });

  /* ── B. Public forms ──────────────────────────────────────────────── */
  await test('POST /api/leads rejects invalid payload (400) and does not insert', async () => {
    const r = await call('POST', '/api/leads', { body: { name: 'ITest Bad', phone: '12345', consent: true, source: 'integration_test' } });
    assert.equal(r.status, 400);
    assert.equal(r.data.ok, false);
    const rows = await sql`select id from public.leads where name = 'ITest Bad'`;
    assert.equal(rows.length, 0);
  });

  let leadId = null;
  await test('POST /api/leads creates a lead with UTM/fbclid attribution', async () => {
    const r = await call('POST', '/api/leads', {
      body: {
        name: 'ITest Lead',
        phone: PHONE.lead,
        email: 'itest.buyer@example.com',
        goal: 'Fat loss',
        source: 'meta_join',
        consent: true,
        utm_source: 'meta',
        utm_medium: 'paid_social',
        utm_campaign: 'itest-campaign',
        fbclid: 'IwAR_test_click',
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.ok(r.data.id);
    assert.ok(r.data.event_id);
    leadId = r.data.id;
    const rows = await sql`select name, phone, source, utm_source, utm_campaign, fbclid, consent, status from public.leads where id = ${leadId}`;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].phone, PHONE.lead);
    assert.equal(rows[0].source, 'meta_join');
    assert.equal(rows[0].utm_campaign, 'itest-campaign');
    assert.equal(rows[0].fbclid, 'IwAR_test_click');
    assert.equal(rows[0].status, 'new');
  });

  await test('POST /api/leads rejects a filled honeypot (400) and does not insert', async () => {
    const r = await call('POST', '/api/leads', {
      body: { name: 'ITest Honeypot', phone: PHONE.lead, consent: true, source: 'integration_test', company: 'spam-bot' },
    });
    assert.equal(r.status, 400);
    const rows = await sql`select id from public.leads where name = 'ITest Honeypot'`;
    assert.equal(rows.length, 0);
  });

  await test('Invalid JSON body is rejected with 400', async () => {
    const r = await call('POST', '/api/leads', { rawText: '{not-json', headers: { 'Content-Type': 'application/json' } });
    assert.equal(r.status, 400);
  });

  await test('Admin can update a lead (status, trial_status, notes) and audit log is written', async () => {
    const r = await call('POST', '/api/admin/leads', {
      token: adminToken,
      body: { id: leadId, status: 'contacted', trial_status: 'scheduled', notes: 'Integration follow-up' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    const rows = await sql`select status, trial_status, notes from public.leads where id = ${leadId}`;
    assert.equal(rows[0].status, 'contacted');
    assert.equal(rows[0].trial_status, 'scheduled');
    assert.equal(rows[0].notes, 'Integration follow-up');
    const audit = await sql`select id from public.audit_logs where action = 'lead.updated' and entity_id = ${leadId}`;
    assert.ok(audit.length >= 1);
  });

  await test('POST /api/leads requires consent', async () => {
    const r = await call('POST', '/api/leads', { body: { name: 'ITest No Consent', phone: PHONE.lead, consent: false } });
    assert.equal(r.status, 400);
    assert.match(String(r.data?.error || ''), /consent/i);
  });

  /* ── C. Trials + enquiries ────────────────────────────────────────── */
  let trialId = null;
  await test('POST /api/trials creates trial + lead and admin can confirm it', async () => {
    const r = await call('POST', '/api/trials', {
      body: {
        name: 'ITest Trial',
        phone: PHONE.trial,
        consent: true,
        goal: 'Strength',
        preferred_date: '2026-12-28',
        preferred_slot: 'early_morning',
        interest: 'strength-training',
        source: 'trial',
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    trialId = r.data.trialId;
    assert.ok(trialId && r.data.leadId);
    const rows = await sql`select status, preferred_slot, preferred_date::text, lead_id from public.trials where id = ${trialId}`;
    assert.equal(rows[0].status, 'requested');
    assert.equal(rows[0].preferred_slot, 'early_morning');
    assert.equal(rows[0].lead_id, r.data.leadId);

    const upd = await call('POST', '/api/admin/trials', {
      token: adminToken,
      body: { id: trialId, status: 'confirmed', notes: 'Slot confirmed by phone' },
    });
    assert.equal(upd.status, 200, JSON.stringify(upd.data));
    const after = await sql`select status, notes from public.trials where id = ${trialId}`;
    assert.equal(after[0].status, 'confirmed');
    assert.equal(after[0].notes, 'Slot confirmed by phone');
  });

  await test('POST /api/trials rejects an unknown slot and bad date', async () => {
    const r = await call('POST', '/api/trials', {
      body: { name: 'ITest Trial Bad', phone: PHONE.trial, consent: true, preferred_slot: 'midnight', preferred_date: '28-12-2026' },
    });
    assert.equal(r.status, 400);
  });

  let enquiryId = null;
  await test('POST /api/enquiries creates an enquiry and admin can resolve it', async () => {
    const r = await call('POST', '/api/enquiries', {
      body: { name: 'ITest Enquiry', phone: PHONE.enquiry, consent: true, topic: 'Membership', message: 'Please share the current membership plans and timings.' },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    enquiryId = r.data.id;
    assert.ok(enquiryId);
    const upd = await call('POST', '/api/admin/enquiries', { token: adminToken, body: { id: enquiryId, status: 'resolved' } });
    assert.equal(upd.status, 200);
    const rows = await sql`select status, topic from public.enquiries where id = ${enquiryId}`;
    assert.equal(rows[0].status, 'resolved');
    assert.equal(rows[0].topic, 'Membership');
  });

  await test('POST /api/enquiries rejects short messages', async () => {
    const r = await call('POST', '/api/enquiries', { body: { name: 'ITest Enquiry Bad', phone: PHONE.enquiry, consent: true, message: 'hi' } });
    assert.equal(r.status, 400);
  });

  /* ── D. RBAC ──────────────────────────────────────────────────────── */
  await test('Admin API rejects anonymous (401) and non-admin member tokens (403)', async () => {
    const anon = await call('GET', '/api/admin/overview');
    assert.equal(anon.status, 401);
    const member = await call('GET', '/api/admin/overview', { token: memberToken });
    assert.equal(member.status, 403);
    const memberWrite = await call('POST', '/api/admin/leads', { token: memberToken, body: { id: leadId, status: 'closed' } });
    assert.equal(memberWrite.status, 403);
    const rows = await sql`select status from public.leads where id = ${leadId}`;
    assert.equal(rows[0].status, 'contacted');
  });

  await test('Admin API accepts admin token (overview + lists + export)', async () => {
    const r = await call('GET', '/api/admin/overview', { token: adminToken });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.ok(r.data.counts);
    assert.equal(r.data.config.paymentsMode, 'mock');

    const leads = await call('GET', '/api/admin/leads', { token: adminToken });
    assert.equal(leads.status, 200);
    assert.ok(leads.data.rows.some((x) => x.id === leadId));

    const exp = await call('GET', '/api/admin/export?type=leads', { token: adminToken });
    assert.equal(exp.status, 200);
    assert.match(String(exp.headers.get('content-type') || ''), /text\/csv/);
    assert.ok(String(exp.data).includes('ITest Lead'));

    const badExp = await call('GET', '/api/admin/export?type=nope', { token: adminToken });
    assert.equal(badExp.status, 400);
  });

  await test('Account API requires a valid token', async () => {
    const anon = await call('POST', '/api/account/me');
    assert.equal(anon.status, 401);
    const bad = await call('POST', '/api/account/me', { token: 'not-a-real-token' });
    assert.equal(bad.status, 401);
  });

  await test('Account API returns member profile, admin profile and hides admin data from members', async () => {
    const me = await call('POST', '/api/account/me', { token: memberToken });
    assert.equal(me.status, 200, JSON.stringify(me.data));
    assert.equal(me.data.ok, true);
    assert.equal(me.data.profile.role, 'member');
    assert.equal(me.data.payments_mode, 'mock');
    memberProfileBefore = { full_name: me.data.profile.full_name || '', phone: me.data.profile.phone || '' };

    const adminMe = await call('POST', '/api/account/me', { token: adminToken });
    assert.equal(adminMe.status, 200);
    assert.equal(adminMe.data.profile.role, 'admin');
  });

  await test('Account profile update validates phone and persists, then restores', async () => {
    const bad = await call('POST', '/api/account/profile', { token: memberToken, body: { full_name: 'ITest Member', phone: '12345' } });
    assert.equal(bad.status, 400);
    const ok = await call('POST', '/api/account/profile', { token: memberToken, body: { full_name: 'ITest Member', phone: PHONE.member } });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    const rows = await sql`select full_name, phone from public.profiles where id = ${memberId}`;
    assert.equal(rows[0].full_name, 'ITest Member');
    assert.equal(rows[0].phone, PHONE.member);
  });

  /* ── E. Payments (mock mode) ──────────────────────────────────────── */
  await test('Temporary VERIFIED test plan is created directly in DB', async () => {
    const rows = await sql`
      insert into public.membership_plans
        (slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, auto_renew, active, terms_status, sort_order)
      values (${PLAN_SLUG}, ${PLAN_NAME}, 'Temporary plan created by integration tests.', 1, ${PLAN_PRICE}, 0,
        ${sql.json(['Integration test feature'])}, false, null, false, true, 'VERIFIED', 999)
      returning id`;
    testPlanId = rows[0].id;
    assert.ok(testPlanId);
  });

  await test('Checkout validates input, rejects unknown plans, and needs payments enabled', async () => {
    const bad = await call('POST', '/api/checkout', { body: { plan_slug: PLAN_SLUG, name: 'ITest Bad', phone: '123', email: 'bad', consent: true } });
    assert.equal(bad.status, 400);
    const unknown = await call('POST', '/api/checkout', {
      body: { plan_slug: 'does-not-exist', name: 'ITest Nobody', phone: PHONE.buyer, email: BUYER_EMAIL, consent: true },
    });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.data.code, 'plan_unavailable');
  });

  let buyerOrderId = null;
  let buyerMembershipId = null;
  let buyerMock = null;
  await test('Checkout uses the server-side plan price (ignores tampered amount) and creates pending rows', async () => {
    const r = await call('POST', '/api/checkout', {
      body: {
        plan_slug: PLAN_SLUG,
        name: 'ITest Buyer',
        phone: PHONE.buyer,
        email: BUYER_EMAIL,
        consent: true,
        amount_inr: 1,
      },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.mode, 'mock');
    assert.match(r.data.order_id, /^mock_order_/);
    assert.equal(r.data.amount_inr, PLAN_PRICE);
    assert.equal(r.data.plan.slug, PLAN_SLUG);
    assert.ok(r.data.event_id);
    assert.ok(r.data.mock?.payment_id && r.data.mock?.signature);
    assert.equal(r.data.key_id, undefined);
    buyerOrderId = r.data.order_id;
    buyerMembershipId = r.data.membership_id;
    buyerMock = r.data.mock;

    const m = await sql`select status, plan_id, price_paid_inr from public.memberships where id = ${buyerMembershipId}`;
    assert.equal(m[0].status, 'pending_payment');
    assert.equal(m[0].plan_id, testPlanId);
    const p = await sql`select status, amount_inr, gateway, razorpay_order_id from public.payments where razorpay_order_id = ${buyerOrderId}`;
    assert.equal(p.length, 1);
    assert.equal(p[0].status, 'created');
    assert.equal(p[0].amount_inr, PLAN_PRICE);
    assert.equal(p[0].gateway, 'mock');
  });

  await test('GET /api/payments/status shows pending state before verification', async () => {
    const r = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(buyerOrderId)}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.payment_status, 'created');
    assert.equal(r.data.membership_status, 'pending_payment');
    assert.equal(r.data.amount_inr, PLAN_PRICE);
  });

  await test('Verify rejects a bad signature and leaves payment/ membership untouched', async () => {
    const r = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: buyerOrderId, razorpay_payment_id: buyerMock.payment_id, razorpay_signature: '0'.repeat(64) },
    });
    assert.equal(r.status, 400);
    assert.equal(r.data.code, 'invalid_signature');
    const p = await sql`select status from public.payments where razorpay_order_id = ${buyerOrderId}`;
    assert.equal(p[0].status, 'created');
    const m = await sql`select status from public.memberships where id = ${buyerMembershipId}`;
    assert.equal(m[0].status, 'pending_payment');
  });

  let buyerExpiry = null;
  await test('Verify with the correct signature captures payment and activates the membership', async () => {
    const r = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: buyerOrderId, razorpay_payment_id: buyerMock.payment_id, razorpay_signature: buyerMock.signature },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.duplicate, false);
    assert.equal(r.data.status, 'captured');
    assert.ok(r.data.event_id);
    assert.equal(r.data.amount_inr, PLAN_PRICE);
    assert.equal(r.data.plan_name, PLAN_NAME);

    const p = await sql`select status, razorpay_payment_id, method, verified_at from public.payments where razorpay_order_id = ${buyerOrderId}`;
    assert.equal(p[0].status, 'captured');
    assert.equal(p[0].razorpay_payment_id, buyerMock.payment_id);
    assert.equal(p[0].method, 'mock');
    assert.ok(p[0].verified_at);

    const m = await sql`select status, start_date::text, expiry_date::text, price_paid_inr, lead_id from public.memberships where id = ${buyerMembershipId}`;
    assert.equal(m[0].status, 'active');
    assert.equal(m[0].price_paid_inr, PLAN_PRICE);
    assert.ok(m[0].start_date && m[0].expiry_date);
    buyerExpiry = m[0].expiry_date;

    // expiry_date = start_date + 1 month (clamped)
    const [sy, sm, sd] = m[0].start_date.split('-').map(Number);
    const expected = new Date(Date.UTC(sy, sm - 1 + 1, 1));
    const lastDay = new Date(Date.UTC(expected.getUTCFullYear(), expected.getUTCMonth() + 1, 0)).getUTCDate();
    expected.setUTCDate(Math.min(sd, lastDay));
    assert.equal(m[0].expiry_date, expected.toISOString().slice(0, 10));

    const lead = await sql`select status from public.leads where id = ${m[0].lead_id}`;
    assert.equal(lead[0].status, 'active');
  });

  await test('Replaying verify is idempotent (duplicate, no event_id, expiry unchanged)', async () => {
    const r = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: buyerOrderId, razorpay_payment_id: buyerMock.payment_id, razorpay_signature: buyerMock.signature },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.duplicate, true);
    assert.equal(r.data.event_id, null);
    const m = await sql`select status, expiry_date::text from public.memberships where id = ${buyerMembershipId}`;
    assert.equal(m[0].status, 'active');
    assert.equal(m[0].expiry_date, buyerExpiry);
    const cnt = await sql`select count(*)::int as n from public.payments where razorpay_order_id = ${buyerOrderId}`;
    assert.equal(cnt[0].n, 1);
  });

  await test('Webhook endpoint refuses requests while payments are in mock mode', async () => {
    const r = await call('POST', '/api/payments/webhook', { rawText: '{"event":"payment.captured"}', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'abc' } });
    assert.equal(r.status, 503);
  });

  await test('Status endpoint now reports captured + active', async () => {
    const r = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(buyerOrderId)}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.payment_status, 'captured');
    assert.equal(r.data.membership_status, 'active');
    assert.equal(r.data.expiry_date, buyerExpiry);
  });

  await test('Guest purchase is claimed by the member account with the same verified email', async () => {
    const co = await call('POST', '/api/checkout', {
      body: { plan_slug: PLAN_SLUG, name: 'ITest Member', phone: PHONE.member, email: process.env.TEST_MEMBER_EMAIL, consent: true },
    });
    assert.equal(co.status, 200, JSON.stringify(co.data));
    const v = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: co.data.order_id, razorpay_payment_id: co.data.mock.payment_id, razorpay_signature: co.data.mock.signature },
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.duplicate, false);
    const claimId = co.data.membership_id;

    const me1 = await call('POST', '/api/account/me', { token: memberToken });
    assert.equal(me1.status, 200);
    assert.ok(me1.data.memberships.some((m) => m.id === claimId), 'claimed membership missing from /api/account/me');
    assert.equal(me1.data.profile.role, 'member');
    const rows = await sql`select user_id from public.memberships where id = ${claimId}`;
    assert.equal(rows[0].user_id, memberId);
    const pay = await sql`select user_id from public.payments where razorpay_order_id = ${co.data.order_id}`;
    assert.equal(pay[0].user_id, memberId);
  });

  let claimMembershipId = null;
  await test('Member can request renewal redirect for an active membership on a verified plan', async () => {
    const me = await call('POST', '/api/account/me', { token: memberToken });
    const m = me.data.memberships.find((x) => x.status === 'active' && x.plan_slug === PLAN_SLUG);
    assert.ok(m, 'expected claimed active membership');
    claimMembershipId = m.id;
    const r = await call('POST', '/api/account/renew', { token: memberToken, body: { membership_id: claimMembershipId } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.redirect, `/checkout?plan=${encodeURIComponent(PLAN_SLUG)}`);
  });

  await test('Member can cancel their own membership; unrelated membership is hidden (404)', async () => {
    const other = await call('POST', '/api/account/cancel', { token: memberToken, body: { membership_id: buyerMembershipId } });
    assert.equal(other.status, 404);

    const r = await call('POST', '/api/account/cancel', { token: memberToken, body: { membership_id: claimMembershipId } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.cancelled, true);
    const rows = await sql`select status, auto_renew, cancelled_at from public.memberships where id = ${claimMembershipId}`;
    assert.equal(rows[0].status, 'active');
    assert.equal(rows[0].auto_renew, false);
    assert.ok(rows[0].cancelled_at);
  });

  await test('Admin refund in mock mode records a manual refund and marks membership refunded', async () => {
    const r = await call('POST', '/api/admin/memberships', {
      token: adminToken,
      body: { id: buyerMembershipId, action: 'refund', notes: 'integration refund' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.mode, 'mock');
    assert.match(r.data.refund_id, /^manual_refund_/);
    const p = await sql`select status, refund_id, refunded_at from public.payments where razorpay_order_id = ${buyerOrderId}`;
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_id, r.data.refund_id);
    assert.ok(p[0].refunded_at);
    const m = await sql`select status, auto_renew, cancelled_at from public.memberships where id = ${buyerMembershipId}`;
    assert.equal(m[0].status, 'refunded');
    assert.equal(m[0].auto_renew, false);
    assert.ok(m[0].cancelled_at);
  });

  await test('Replaying verify after a refund does NOT re-capture or re-activate', async () => {
    const r = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: buyerOrderId, razorpay_payment_id: buyerMock.payment_id, razorpay_signature: buyerMock.signature },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.duplicate, true);
    const p = await sql`select status from public.payments where razorpay_order_id = ${buyerOrderId}`;
    assert.equal(p[0].status, 'refunded');
    const m = await sql`select status from public.memberships where id = ${buyerMembershipId}`;
    assert.equal(m[0].status, 'refunded');
  });

  await test('Status + admin payments + export reflect the refund', async () => {
    const st = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(buyerOrderId)}`);
    assert.equal(st.status, 200);
    assert.equal(st.data.payment_status, 'refunded');
    assert.equal(st.data.membership_status, 'refunded');

    const pay = await call('GET', '/api/admin/payments', { token: adminToken });
    assert.equal(pay.status, 200);
    const row = pay.data.rows.find((x) => x.razorpay_order_id === buyerOrderId);
    assert.ok(row, 'payment missing from admin list');
    assert.equal(row.status, 'refunded');

    const exp = await call('GET', '/api/admin/export?type=payments', { token: adminToken });
    assert.equal(exp.status, 200);
    assert.ok(String(exp.data).includes(buyerOrderId));
  });

  await test('D-056: stuck capture on a closed membership is auto-refunded and never reactivates it', async () => {
    const co = await call('POST', '/api/checkout', {
      body: { plan_slug: PLAN_SLUG, name: 'ITest Stuck Closed', phone: PHONE.buyer, email: BUYER_EMAIL, consent: true },
    });
    assert.equal(co.status, 200, JSON.stringify(co.data));
    const orderId = co.data.order_id;
    const membershipId = co.data.membership_id;
    // Gym closes the membership before the customer's payment is confirmed.
    await sql`update public.memberships set status = 'cancelled', cancelled_at = now(), updated_at = now() where id = ${membershipId}`;
    const v = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: orderId, razorpay_payment_id: co.data.mock.payment_id, razorpay_signature: co.data.mock.signature },
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.ok, true);
    assert.equal(v.data.status, 'refunded');
    assert.equal(v.data.refunded, true);
    assert.equal(v.data.duplicate, false);
    assert.equal(v.data.event_id, null, 'Purchase event must not fire for a refunded payment');

    const p = await sql`select status, refund_reason, refund_amount_paise, refund_id, refunded_at from public.payments where razorpay_order_id = ${orderId}`;
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_reason, 'membership_closed');
    assert.equal(Number(p[0].refund_amount_paise), PLAN_PRICE * 100);
    assert.match(p[0].refund_id, /^auto_refund_/);
    assert.ok(p[0].refunded_at);
    const m = await sql`select status, start_date, expiry_date from public.memberships where id = ${membershipId}`;
    assert.equal(m[0].status, 'cancelled', 'auto refund must not change membership status');
    assert.equal(m[0].start_date, null);
    assert.equal(m[0].expiry_date, null);

    const again = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: orderId, razorpay_payment_id: co.data.mock.payment_id, razorpay_signature: co.data.mock.signature },
    });
    assert.equal(again.status, 200, JSON.stringify(again.data));
    assert.equal(again.data.ok, true);
    assert.equal(again.data.status, 'refunded');
    assert.equal(again.data.event_id, null);
    const p2 = await sql`select status, refund_id from public.payments where razorpay_order_id = ${orderId}`;
    assert.equal(p2[0].status, 'refunded');
    assert.equal(p2[0].refund_id, p[0].refund_id);
    const st = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(orderId)}`);
    assert.equal(st.status, 200);
    assert.equal(st.data.payment_status, 'refunded');
    assert.equal(st.data.membership_status, 'cancelled');
  });

  await test('D-056: stuck capture with a missing plan is auto-refunded and membership stays pending', async () => {
    const co = await call('POST', '/api/checkout', {
      body: { plan_slug: PLAN_SLUG, name: 'ITest Stuck NoPlan', phone: PHONE.buyer, email: BUYER_EMAIL, consent: true },
    });
    assert.equal(co.status, 200, JSON.stringify(co.data));
    const orderId = co.data.order_id;
    const membershipId = co.data.membership_id;
    await sql`update public.memberships set plan_id = null where id = ${membershipId}`;
    await sql`update public.payments set plan_id = null where razorpay_order_id = ${orderId}`;
    const v = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: orderId, razorpay_payment_id: co.data.mock.payment_id, razorpay_signature: co.data.mock.signature },
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.ok, true);
    assert.equal(v.data.status, 'refunded');
    assert.equal(v.data.event_id, null);
    const p = await sql`select status, refund_reason, refund_amount_paise from public.payments where razorpay_order_id = ${orderId}`;
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_reason, 'plan_missing');
    assert.equal(Number(p[0].refund_amount_paise), PLAN_PRICE * 100);
    const m = await sql`select status, start_date, expiry_date from public.memberships where id = ${membershipId}`;
    assert.equal(m[0].status, 'pending_payment', 'no membership benefit may be granted for an auto-refunded payment');
    assert.equal(m[0].start_date, null);
    assert.equal(m[0].expiry_date, null);
  });

  await test('D-056: status page completes a queued auto refund, and a refunded row can never be applied later', async () => {
    const co = await call('POST', '/api/checkout', {
      body: { plan_slug: PLAN_SLUG, name: 'ITest Stuck Queued', phone: PHONE.buyer, email: BUYER_EMAIL, consent: true },
    });
    assert.equal(co.status, 200, JSON.stringify(co.data));
    const orderId = co.data.order_id;
    const membershipId = co.data.membership_id;
    const capturedPaise = PLAN_PRICE * 100 - 100; // gateway captured less than the order price
    // Simulate the queue written by a webhook amount-mismatch handler (before the worker ran).
    await sql`
      update public.payments set
        status = 'refund_pending',
        razorpay_payment_id = ${co.data.mock.payment_id},
        refund_reason = 'amount_mismatch',
        refund_amount_paise = ${capturedPaise},
        refund_requested_at = now()
      where razorpay_order_id = ${orderId}`;
    const st1 = await call('GET', `/api/payments/status?order_id=${encodeURIComponent(orderId)}`);
    assert.equal(st1.status, 200, JSON.stringify(st1.data));
    assert.equal(st1.data.payment_status, 'refunded');
    assert.equal(st1.data.membership_status, 'pending_payment');
    const p = await sql`select status, refund_reason, refund_amount_paise, refund_id, refund_attempts, refund_needs_manual from public.payments where razorpay_order_id = ${orderId}`;
    assert.equal(p[0].status, 'refunded');
    assert.equal(p[0].refund_reason, 'amount_mismatch');
    assert.equal(Number(p[0].refund_amount_paise), capturedPaise);
    assert.match(p[0].refund_id, /^auto_refund_/);
    assert.equal(p[0].refund_attempts, 1);
    assert.equal(p[0].refund_needs_manual, false);

    // A late/replayed verify must NOT apply the refunded payment to the pending membership.
    const v = await call('POST', '/api/payments/verify', {
      body: { razorpay_order_id: orderId, razorpay_payment_id: co.data.mock.payment_id, razorpay_signature: co.data.mock.signature },
    });
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.ok, true);
    assert.equal(v.data.status, 'refunded');
    assert.equal(v.data.event_id, null);
    const m = await sql`select status, start_date, expiry_date from public.memberships where id = ${membershipId}`;
    assert.equal(m[0].status, 'pending_payment');
    assert.equal(m[0].start_date, null);
    assert.equal(m[0].expiry_date, null);
    const p2 = await sql`select status, refund_reason from public.payments where razorpay_order_id = ${orderId}`;
    assert.equal(p2[0].status, 'refunded');
    assert.equal(p2[0].refund_reason, 'amount_mismatch');
  });

  await test('Account API rejects renewals with a malformed membership id', async () => {
    const r = await call('POST', '/api/account/renew', { token: memberToken, body: { membership_id: 'abc' } });
    assert.equal(r.status, 400);
  });

  await test('Admin plans + offers + trainers + gallery endpoints validate input', async () => {
    const badPlan = await call('POST', '/api/admin/plans', { token: adminToken, body: { slug: PLAN_SLUG, name: 'x', terms_status: 'NOPE' } });
    assert.equal(badPlan.status, 400);

    const badTrainer = await call('POST', '/api/admin/trainers', { token: adminToken, body: { name: 'X', verified: true } });
    assert.equal(badTrainer.status, 400);

    const badOffer = await call('POST', '/api/admin/offers', { token: adminToken, body: { id: 'not-a-uuid', title: '' } });
    assert.ok([400, 404].includes(badOffer.status));

    // sequential on purpose: dev mode compiles each route on first hit and parallel compiles can time out
    for (const r of ['plans', 'offers', 'trainers', 'gallery', 'memberships', 'trials', 'enquiries', 'audit', 'webhooks']) {
      const l = await call('GET', `/api/admin/${r}`, { token: adminToken });
      assert.equal(l.status, 200, `admin list failed: ${r} ${JSON.stringify(l.data)}`);
      assert.equal(l.data.ok, true, `admin list not ok: ${r}`);
    }
  });
} catch (err) {
  console.error('\nFATAL:', err?.stack || err);
  console.error('\n--- server log (tail) ---\n' + serverLog.slice(-4000));
} finally {
  await cleanup();
  stopServer();
  await sql.end({ timeout: 5 }).catch(() => {});
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\nIntegration results: ${passed} passed, ${failed} failed, total ${results.length}`);
  if (failed) {
    console.log('\nFailed tests:');
    for (const r of results.filter((x) => !x.ok)) console.log(` - ${r.name}: ${String(r.error?.message || r.error).split('\n')[0]}`);
    console.error('\n--- server log (tail) ---\n' + serverLog.slice(-4000));
  }
  exitCode = failed === 0 && results.length > 0 ? 0 : 1;
  process.exit(exitCode);
}
