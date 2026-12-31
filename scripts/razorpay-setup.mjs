#!/usr/bin/env node
/**
 * D-045 - Create Razorpay subscription plans (autopay mandates) for the active Club T3 GYM membership plans
 * and store their ids in public.razorpay_plan_map for the current key mode (test / live).
 *
 * Usage:  npm run razorpay:setup            (uses RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET from .env.local)
 *         npm run razorpay:setup -- --dry-run
 *         npm run razorpay:setup -- --plan=ignite-monthly,momentum-quarterly
 *
 * Test-mode and live-mode plan ids are different, so each mode gets its own rows. Re-running is safe:
 * plans that already have a row for the current mode are skipped.
 * Never prints key ids or secrets.
 */
import postgres from 'postgres';
import { loadEnv } from './lib/env.mjs';

loadEnv();

const keyId = process.env.RAZORPAY_KEY_ID || '';
const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
if (!keyId || !keySecret) {
  console.error('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set in .env.local. Nothing to do.');
  process.exit(1);
}
const mode = keyId.startsWith('rzp_test_') ? 'test' : 'live';
const dbUrl = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL (or DIRECT_DATABASE_URL) is not set in .env.local.');
  process.exit(1);
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const onlyArg = args.find((a) => a.startsWith('--plan='));
const only = onlyArg ? onlyArg.slice('--plan='.length).split(',').map((s) => s.trim()).filter(Boolean) : null;

/** Same rule as lib/payments.ts autopayPeriodForMonths: only durations Razorpay can bill exactly. */
function autopayPeriodForMonths(months) {
  const m = Math.round(Number(months));
  if (!Number.isFinite(m) || m <= 0) return null;
  if (m % 12 === 0) return m / 12 <= 10 ? { period: 'yearly', interval: m / 12 } : null;
  if (m >= 1 && m <= 11) return { period: 'monthly', interval: m };
  return null;
}

function totalCountForMonths(months) {
  const m = Math.max(1, Math.round(months || 1));
  if (m % 12 === 0) return 10;
  return Math.max(6, Math.min(60, Math.round(60 / m)));
}

async function razorpay(method, path, body) {
  const res = await fetch(`https://api.razorpay.com${path}`, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.description || `Razorpay API error (${res.status})`);
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

const sql = postgres(dbUrl, { max: 1, prepare: false, ssl: 'require', connect_timeout: 20, idle_timeout: 5 });

try {
  const plans = await sql`
    select slug, name, description, duration_months, price_inr from public.membership_plans
    where active = true and terms_status = 'VERIFIED' and price_inr > 0 and duration_months is not null
      and (valid_from is null or valid_from <= current_date) and (valid_to is null or valid_to >= current_date)
    order by sort_order asc, created_at asc
  `;
  if (plans.length === 0) {
    console.log('No active VERIFIED membership plans found. Nothing to do.');
    process.exit(0);
  }
  const existing = await sql`select plan_slug, razorpay_plan_id, period, interval_count, total_count, amount_inr from public.razorpay_plan_map where mode = ${mode}`;
  const existingBySlug = new Map(existing.map((r) => [r.plan_slug, r]));

  console.log(`Razorpay key mode: ${mode}. ${plans.length} active plan(s) found.`);
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const plan of plans) {
    if (only && !only.includes(plan.slug)) continue;
    const expected = autopayPeriodForMonths(plan.duration_months);
    if (!expected) {
      console.log(`skip    ${plan.name} (${plan.slug}): ${plan.duration_months} month duration cannot be billed exactly by Razorpay autopay`);
      skipped += 1;
      continue;
    }
    const { period, interval } = expected;
    const totalCount = totalCountForMonths(plan.duration_months);
    const label = `${plan.name} (${plan.slug}) - Rs ${plan.price_inr} every ${plan.duration_months} month(s) [${period} x ${interval}, ${totalCount} cycles]`;

    const current = existingBySlug.get(plan.slug);
    if (current) {
      // Drift check: a mapped Razorpay plan is immutable, so a changed price or duration needs a NEW plan.
      const drift = current.amount_inr !== plan.price_inr || current.period !== period || current.interval_count !== interval;
      if (!drift && current.total_count === totalCount) {
        console.log(`skip    ${label}: already mapped to ${current.razorpay_plan_id}`);
        skipped += 1;
        continue;
      }
      if (!drift) {
        if (dryRun) {
          console.log(`dry-run ${label}: would refresh total_count ${current.total_count} -> ${totalCount}`);
          continue;
        }
        await sql`update public.razorpay_plan_map set total_count = ${totalCount}, updated_at = now()
                  where plan_slug = ${plan.slug} and mode = ${mode}`;
        console.log(`updated ${label}: total_count ${current.total_count} -> ${totalCount} (kept ${current.razorpay_plan_id})`);
        updated += 1;
        continue;
      }
      console.log(`drift   ${label}: mapped ${current.razorpay_plan_id} is Rs ${current.amount_inr} [${current.period} x ${current.interval_count}] - creating a new Razorpay plan`);
    }
    if (dryRun) {
      console.log(`dry-run ${label}: would ${current ? 'replace the drifted mapping' : 'create Razorpay plan'}`);
      continue;
    }
    try {
      const rzpPlan = await razorpay('POST', '/v1/plans', {
        period,
        interval,
        item: {
          name: `Club T3 GYM - ${plan.name}`.slice(0, 60),
          amount: Math.round(plan.price_inr * 100),
          currency: 'INR',
          description: (plan.description || `Club T3 GYM Sector 4 - ${plan.name} membership, ${plan.duration_months} month(s), auto-renewing.`).slice(0, 250),
        },
        notes: { gym: 'club-t3-sec4', plan_slug: plan.slug },
      });
      if (!rzpPlan?.id) throw new Error('Razorpay did not return a plan id');
      await sql`
        insert into public.razorpay_plan_map (plan_slug, mode, razorpay_plan_id, period, interval_count, total_count, amount_inr)
        values (${plan.slug}, ${mode}, ${rzpPlan.id}, ${period}, ${interval}, ${totalCount}, ${plan.price_inr})
        on conflict (plan_slug, mode) do update set
          razorpay_plan_id = excluded.razorpay_plan_id, period = excluded.period, interval_count = excluded.interval_count,
          total_count = excluded.total_count, amount_inr = excluded.amount_inr, updated_at = now()
      `;
      console.log(`${current ? 'replaced' : 'created'} ${label}: ${rzpPlan.id}${current ? ` (old mapping ${current.razorpay_plan_id}; existing mandates on the old plan keep their old price and are flagged amount_mismatch on the next charge - cancel/migrate them in the Razorpay dashboard)` : ''}`);
      if (current) updated += 1;
      else created += 1;
    } catch (err) {
      failed += 1;
      console.error(`FAILED  ${label}: ${err.message}`);
      if (err.status === 401 || err.status === 403) {
        console.error(
          '\nRazorpay refused the Subscriptions API call. The Subscriptions product is not enabled on this Razorpay account yet.\n' +
            'On https://dashboard.razorpay.com/app/subscriptions click "Get Started" (and complete any activation / KYC steps it asks for),\n' +
            'or raise a request with Razorpay support, then run "npm run razorpay:setup" again.\n' +
            'Until then one-time payments keep working and the checkout simply does not offer auto-pay.',
        );
        break;
      }
    }
  }

  console.log(`Done. created=${created} updated=${updated} skipped=${skipped} failed=${failed} (mode=${mode})`);
  process.exit(failed > 0 ? 1 : 0);
} catch (err) {
  console.error('razorpay:setup failed:', err.message);
  process.exit(1);
} finally {
  await sql.end({ timeout: 5 }).catch(() => {});
}
