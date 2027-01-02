import { getSql } from '@/lib/db';
import { getPaymentsMode } from '@/lib/payments';
import { getAutoRefundCounts, runDueAutoRefunds } from '@/lib/refunds';
import { generateWithFallback, freeAiConfigured, type LlmMessage } from '@/lib/guide/llm';
import { containsSecretLeak, sanitizeReplyText } from '@/lib/guide/security';
import type {
  MechanicConfig,
  MechanicDashboardResponse,
  MechanicFinding,
  MechanicFindingStatus,
  MechanicGuideLog,
  MechanicRun,
  MechanicRunResult,
  MechanicRunStatus,
  MechanicSeverity,
  MechanicTrigger,
} from './types';

type Sql = ReturnType<typeof getSql>;

export const MECHANIC_SCHEDULE = '0 2 * * *';
export const MECHANIC_SCHEDULE_LABEL = 'Daily at 07:30 IST (02:00 UTC)';

const REQUIRED_TABLES = [
  'profiles',
  'account_registry',
  'admin_permissions',
  'membership_plans',
  'memberships',
  'payments',
  'webhook_events',
  'audit_logs',
  'guide_logs',
  'mechanic_runs',
  'mechanic_findings',
  'mechanic_logs',
];

function errText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Never persist connection strings/credentials in an error message.
  return raw.replace(/(postgres(?:ql)?:\/\/)[^\s]+/gi, '$1[redacted]').slice(0, 240);
}

function finding(input: {
  key: string;
  category: string;
  title: string;
  severity: MechanicSeverity;
  status: MechanicFindingStatus;
  summary: string;
  impact?: string;
  action?: string;
  details?: Record<string, unknown> | null;
}): MechanicFinding {
  return {
    check_key: input.key,
    category: input.category,
    title: input.title,
    severity: input.severity,
    status: input.status,
    summary: input.summary,
    impact: input.impact || 'No impact while this stays healthy.',
    action_taken: input.action || 'No action needed.',
    details: input.details ?? null,
  };
}

/** Safe self-fixes Mechanic is allowed to run. Each one is narrow, reversible-by-admin and audited. */
export const SAFE_FIX_REGISTRY = [
  {
    key: 'expire_past_memberships',
    title: 'Close active memberships whose expiry date has passed',
    description: 'Only changes memberships still marked active/expiring with an expiry_date before today to expired. Never touches payments or active memberships.',
  },
] as const;

export function summarizeFindings(findings: MechanicFinding[]): { runStatus: MechanicRunStatus; headline: string; summary: string; ok: number; fixed: number; unresolved: number } {
  const ok = findings.filter((f) => f.status === 'ok').length;
  const fixed = findings.filter((f) => f.status === 'fixed').length;
  const unresolved = findings.filter((f) => f.status === 'unresolved').length;
  const runStatus: MechanicRunStatus = unresolved > 0 ? 'attention' : fixed > 0 ? 'fixed' : 'healthy';
  const headline =
    runStatus === 'attention'
      ? `${unresolved} ${unresolved === 1 ? 'issue needs' : 'issues need'} attention`
      : runStatus === 'fixed'
        ? `Fixed ${fixed} ${fixed === 1 ? 'issue' : 'issues'} automatically`
        : 'All systems healthy';
  const summary =
    runStatus === 'attention'
      ? `Checked ${findings.length} areas: ${ok} healthy, ${fixed} fixed automatically and ${unresolved} ${unresolved === 1 ? 'needs' : 'need'} your attention. Open the items below to see what each one means and what happens if it is ignored.`
      : runStatus === 'fixed'
        ? `Checked ${findings.length} areas: ${ok} healthy and ${fixed} fixed automatically. Nothing needs your attention right now.`
        : `Checked ${findings.length} areas and everything passed. No action is needed right now.`;
  return { runStatus, headline, summary, ok, fixed, unresolved };
}

type LogEntry = { level: 'info' | 'warn' | 'error'; tool: string; message: string; data?: Record<string, unknown> | null };

async function writeLog(sql: Sql | null, runId: string | null, entry: LogEntry, memory: LogEntry[]): Promise<void> {
  memory.push(entry);
  if (!sql || !runId) return;
  try {
    await sql`
      insert into public.mechanic_logs (run_id, level, tool, message, data)
      values (${runId}, ${entry.level}, ${entry.tool}, ${entry.message.slice(0, 500)}, ${entry.data ? sql.json(entry.data as never) : null})
    `;
  } catch {
    /* logging must never break a check */
  }
}

async function audit(sql: Sql, action: string, entityId: string, details: Record<string, unknown>): Promise<void> {
  try {
    await sql`
      insert into public.audit_logs (actor_email, action, entity, entity_id, details)
      values ('mechanic', ${action}, 'mechanic', ${entityId}, ${sql.json(details as never)})
    `;
  } catch {
    /* best-effort audit */
  }
}

async function maybeAiSummary(
  sql: Sql,
  runId: string,
  trigger: MechanicTrigger,
  findings: MechanicFinding[],
  logMemory: LogEntry[],
): Promise<string | null> {
  const issues = findings.filter((f) => f.status !== 'ok');
  if (!issues.length || !freeAiConfigured()) return null;
  const lines = issues
    .map((f) => `- [${f.status}/${f.severity}] ${f.title}: ${f.summary} Impact: ${f.impact} Action taken: ${f.action_taken}`)
    .join('\n');
  const summaryPrompt = `Trigger: ${trigger}. Findings that are not healthy:\n${lines}`;
  const messages: LlmMessage[] = [
    {
      role: 'system',
      content:
        'You write the Mechanic Agent summary for the Club T3 GYM admin dashboard. In 2-3 plain English sentences (max 70 words), tell the gym owner what happened in this check and what to do next. Only use the provided findings; do not invent facts, do not include secrets, env values, URLs or technical keys. Return ONLY valid JSON: {"summary":"..."}',
    },
    {
      role: 'user',
      content: summaryPrompt,
    },
  ];
  await writeLog(sql, runId, { level: 'info', tool: 'ai.summary.prompt', message: summaryPrompt.slice(0, 2400), data: { promptChars: summaryPrompt.length, issueKeys: issues.map((i) => i.check_key) } }, logMemory);
  const result = await generateWithFallback<{ summary: string }>({
    messages,
    kind: 'mechanic',
    maxTokens: 260,
    temperature: 0.2,
    totalBudgetMs: 8500,
    perModelTimeoutMs: [4000, 4500, 4500],
    validate: (raw) => {
      const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(text) as Record<string, unknown>;
      } catch {
        const s = text.indexOf('{');
        const e = text.lastIndexOf('}');
        if (s < 0 || e <= s) return null;
        try {
          obj = JSON.parse(text.slice(s, e + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
      const summary = sanitizeReplyText(obj.summary);
      if (summary.length < 20 || containsSecretLeak(summary)) return null;
      return { summary };
    },
  });
  if (!result.value) {
    await writeLog(sql, runId, { level: 'warn', tool: 'ai.summary', message: 'AI summary unavailable; using the deterministic summary.', data: { attempts: result.attempts } }, logMemory);
    return null;
  }
  await writeLog(sql, runId, { level: 'info', tool: 'ai.summary', message: `AI summary generated with ${result.model}.`, data: { model: result.model, attempts: result.attempts } }, logMemory);
  return result.value.summary;
}

type CheckRunner = (input: {
  sql: Sql;
  runId: string;
  log: (level: LogEntry['level'], tool: string, message: string, data?: Record<string, unknown> | null) => Promise<void>;
}) => Promise<MechanicFinding[]>;

async function runCheck(
  name: string,
  sql: Sql,
  runId: string | null,
  findings: MechanicFinding[],
  logMemory: LogEntry[],
  fn: CheckRunner,
): Promise<void> {
  const log = (level: LogEntry['level'], tool: string, message: string, data?: Record<string, unknown> | null) =>
    writeLog(sql, runId, { level, tool, message, data }, logMemory);
  const t0 = Date.now();
  await log('info', `check.${name}`, `Running ${name}`);
  try {
    const out = await fn({ sql, runId: runId || '', log });
    findings.push(...out);
    const bad = out.filter((f) => f.status !== 'ok').length;
    await log(bad ? 'warn' : 'info', `check.${name}`, `${name} finished: ${out.length} finding(s), ${bad} needing action.`, { durationMs: Date.now() - t0, keys: out.map((f) => f.check_key) });
  } catch (err) {
    const message = errText(err);
    findings.push(
      finding({
        key: `${name}.check_error`,
        category: 'System',
        title: `The ${name} check could not finish`,
        severity: 'critical',
        status: 'unresolved',
        summary: 'Part of this health check stopped unexpectedly, so its results may be incomplete.',
        impact: 'A hidden problem in this area could go unnoticed until this check runs successfully.',
        action: 'No changes were made. The technical error was recorded in the Mechanic log for review.',
        details: { error: message },
      }),
    );
    await log('error', `check.${name}`, `${name} failed: ${message}`, { error: message, durationMs: Date.now() - t0 });
  }
}

/** Checks the core configuration check keys the Mechanic dashboard exposes. */
export function mechanicConfig(): MechanicConfig {
  return {
    schedule: MECHANIC_SCHEDULE,
    scheduleLabel: MECHANIC_SCHEDULE_LABEL,
    freeAiConfigured: freeAiConfigured(),
    cronConfigured: Boolean(process.env.CRON_SECRET),
    paymentsMode: getPaymentsMode(),
  };
}

export async function runMechanic(opts: { trigger: MechanicTrigger; actorEmail?: string | null }): Promise<MechanicRunResult> {
  const started = Date.now();
  const trigger: MechanicTrigger = opts.trigger === 'scheduled' ? 'scheduled' : 'manual';
  const actorEmail = opts.actorEmail || (trigger === 'scheduled' ? 'cron' : null);
  const createdAt = new Date().toISOString();
  const findings: MechanicFinding[] = [];
  const logs: LogEntry[] = [];

  let sql: Sql;
  try {
    sql = getSql();
  } catch (err) {
    const f = finding({
      key: 'database.config',
      category: 'Database',
      title: 'Database connection is not configured',
      severity: 'critical',
      status: 'unresolved',
      summary: 'The server has no database connection setting, so health checks cannot run and the website cannot load data.',
      impact: 'Sign-in, forms, memberships and payments cannot work until the database is connected.',
      action: 'No automatic change was possible. Add DATABASE_URL in the hosting environment and redeploy.',
      details: { error: errText(err) },
    });
    return {
      persisted: false,
      run: {
        id: null,
        trigger,
        actor_email: actorEmail,
        status: 'failed',
        headline: 'Database is not connected',
        summary: 'Mechanic could not reach the database.',
        ai_summary: null,
        checks_run: 1,
        ok_count: 0,
        fixed_count: 0,
        unresolved_count: 1,
        duration_ms: Date.now() - started,
        error: errText(err),
        created_at: createdAt,
        finished_at: new Date().toISOString(),
      },
      findings: [f],
    };
  }

  // Claim a run row first so failures can still be reported in the dashboard.
  let runId: string | null = null;
  try {
    const rows = await sql<{ id: string; created_at: string }[]>`
      insert into public.mechanic_runs (trigger, actor_email, status, headline, summary)
      values (${trigger}, ${actorEmail}, 'attention', 'Check in progress', 'Mechanic is running its checks.')
      returning id, created_at::text
    `;
    runId = rows[0]?.id || null;
    if (!runId) throw new Error('could not create run row');
  } catch (err) {
    const f = finding({
      key: 'database.write',
      category: 'Database',
      title: 'Database is unreachable for Mechanic',
      severity: 'critical',
      status: 'unresolved',
      summary: 'Mechanic could not save its run, which usually means the database is down or misconfigured.',
      impact: 'The website and admin panel may be failing for everyone until the database is reachable again.',
      action: 'No changes were made. Check the database status and hosting logs, then run the check again.',
      details: { error: errText(err) },
    });
    return {
      persisted: false,
      run: {
        id: null,
        trigger,
        actor_email: actorEmail,
        status: 'failed',
        headline: 'Database is unreachable',
        summary: 'Mechanic could not connect to the database, so no health checks ran.',
        ai_summary: null,
        checks_run: 1,
        ok_count: 0,
        fixed_count: 0,
        unresolved_count: 1,
        duration_ms: Date.now() - started,
        error: errText(err),
        created_at: createdAt,
        finished_at: new Date().toISOString(),
      },
      findings: [f],
    };
  }

  try {
    // 1) Database connectivity + required tables.
    await runCheck('database', sql, runId, findings, logs, async ({ sql: db, log }) => {
      await db`select 1 as ok`;
      const tableRows = await db<{ table_name: string }[]>`select table_name from information_schema.tables where table_schema = 'public'`;
      const present = new Set(tableRows.map((r) => r.table_name));
      const missing = REQUIRED_TABLES.filter((t) => !present.has(t));
      if (missing.length) {
        return [
          finding({
            key: 'database.tables',
            category: 'Database',
            title: 'Some database tables are missing',
            severity: 'critical',
            status: 'unresolved',
            summary: `The database is connected, but ${missing.length} required table(s) could not be found.`,
            impact: 'Features that depend on the missing tables will fail for staff or customers.',
            action: 'No automatic change. Run the database migrations (npm run db:migrate) and run the check again.',
            details: { missing },
          }),
        ];
      }
      await log('info', 'tool.database.query', 'Verified database connection and required tables.', { tables: REQUIRED_TABLES.length });
      return [
        finding({
          key: 'database.connectivity',
          category: 'Database',
          title: 'Database is connected and ready',
          severity: 'info',
          status: 'ok',
          summary: 'The database answered successfully and all required tables are present.',
          impact: 'No impact. Sign-in, forms, payments and admin data can use the database.',
          action: 'No action needed.',
          details: { tablesChecked: REQUIRED_TABLES.length },
        }),
      ];
    });

    // 2) Payments configuration (presence/mode only - never prints or stores key values).
    await runCheck('payments', sql, runId, findings, logs, async ({ log }) => {
      const mode = getPaymentsMode();
      if (mode === 'disabled') {
        return [
          finding({
            key: 'payments.mode_disabled',
            category: 'Payments',
            title: 'Online payments are switched off',
            severity: 'warning',
            status: 'unresolved',
            summary: 'Payments mode is disabled, so the checkout page shows that online payment is opening soon.',
            impact: 'Customers cannot pay online until payments are enabled with valid gateway keys.',
            action: 'No automatic change. When ready, set PAYMENTS_MODE=razorpay and add the gateway keys in the hosting environment, then redeploy.',
          }),
        ];
      }
      if (mode === 'mock') {
        return [
          finding({
            key: 'payments.mock_mode',
            category: 'Payments',
            title: 'Mock payments are active',
            severity: 'critical',
            status: 'unresolved',
            summary: 'Payments are running in mock mode, which shows simulated payment results instead of taking real money.',
            impact: 'Online checkout is not suitable for the public while mock payments are enabled.',
            action: 'No automatic change. Switch payments to Razorpay with real gateway keys for this environment.',
          }),
        ];
      }
      const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
      const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
      const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
      const missing: string[] = [];
      if (!keyId) missing.push('RAZORPAY_KEY_ID');
      if (!keySecret) missing.push('RAZORPAY_KEY_SECRET');
      if (!webhookSecret) missing.push('RAZORPAY_WEBHOOK_SECRET');
      if (missing.length) {
        return [
          finding({
            key: 'payments.razorpay_config',
            category: 'Payments',
            title: 'Razorpay configuration is incomplete',
            severity: 'critical',
            status: 'unresolved',
            summary: `Payments mode is razorpay, but these settings are missing: ${missing.join(', ')}.`,
            impact: 'Online checkout or payment confirmation may fail for customers.',
            action: 'No automatic change. Add the missing values in the hosting environment and redeploy, then run the check again.',
            details: { missing },
          }),
        ];
      }
      const keyMode = keyId.startsWith('rzp_live_') ? 'live' : keyId.startsWith('rzp_test_') ? 'test' : 'unknown';
      if (keyMode === 'unknown') {
        return [
          finding({
            key: 'payments.key_format',
            category: 'Payments',
            title: 'Razorpay key format looks unusual',
            severity: 'warning',
            status: 'unresolved',
            summary: 'Payments are set to razorpay but the key ID does not look like a standard test or live key.',
            impact: 'Online payments may fail until the gateway credentials are corrected.',
            action: 'No automatic change. Replace the gateway key with a valid key from the payment dashboard.',
          }),
        ];
      }
      const out: MechanicFinding[] = [
        finding({
          key: 'payments.razorpay_config',
          category: 'Payments',
          title: keyMode === 'test' ? 'Online payments are configured in test mode' : 'Online payments are configured in live mode',
          severity: 'info',
          status: 'ok',
          summary:
            keyMode === 'test'
              ? 'Gateway keys and the webhook secret are present. The account is using test keys, so payments are simulations only.'
              : 'Gateway keys and the webhook secret are present. Online payments are in live mode.',
          impact: 'No technical issue. Online checkout can start orders.',
          action: 'No action needed.',
          details: { keyMode, webhookSecretPresent: true },
        }),
      ];
      await log('info', 'tool.payments.config', 'Checked payments mode and key presence.', { mode, keyMode });
      const mapRows = await sql<{ plan_slug: string }[]>`select plan_slug from public.razorpay_plan_map where mode = ${keyMode}`;
      if (!mapRows.length) {
        out.push(
          finding({
            key: 'payments.autopay_mapping',
            category: 'Payments',
            title: 'Auto-pay plans are not mapped for this mode',
            severity: 'warning',
            status: 'unresolved',
            summary: `No Razorpay subscription plan mapping was found for ${keyMode} mode.`,
            impact: 'The auto-pay option stays hidden at checkout. One-time card, UPI and net-banking payments still work.',
            action: 'No automatic change. Run npm run razorpay:setup for the current mode, then run the check again.',
            details: { keyMode, mappedPlans: 0 },
          }),
        );
      } else {
        out.push(
          finding({
            key: 'payments.autopay_mapping',
            category: 'Payments',
            title: 'Auto-pay plans are mapped',
            severity: 'info',
            status: 'ok',
            summary: `${mapRows.length} subscription plan mapping(s) found for ${keyMode} mode.`,
            impact: 'No impact.',
            action: 'No action needed.',
            details: { keyMode, mappedPlans: mapRows.length },
          }),
        );
      }
      return out;
    });

    // 3) Webhook ledger: unprocessed claims indicate an interrupted webhook delivery.
    await runCheck('webhooks', sql, runId, findings, logs, async ({ sql: db, log }) => {
      const rows = await db<{ event_id: string; event_type: string }[]>`
        select event_id, event_type from public.webhook_events where processed_at is null order by event_id limit 5
      `;
      const counts = await db<{ n: number }[]>`select count(*)::int as n from public.webhook_events where processed_at is null`;
      const n = counts[0]?.n ?? rows.length;
      const recent = await db<{ n: number }[]>`select count(*)::int as n from public.webhook_events where processed_at > now() - interval '24 hours'`;
      await log('info', 'tool.payments.webhooks', 'Checked webhook ledger for unprocessed claims.', { unprocessed: n, processedLast24h: recent[0]?.n ?? 0 });
      if (rows.length) {
        return [
          finding({
            key: 'payments.webhook_claims',
            category: 'Payments',
            title: 'Payment webhook events are waiting to be processed',
            severity: 'critical',
            status: 'unresolved',
            summary: `${n} webhook event(s) were claimed but not marked as processed.`,
            impact: 'A customer payment confirmation may not have been applied yet. Memberships can be delayed until the event is retried or checked manually.',
            action: 'No automatic change. Razorpay retries webhooks; check the Payments tab and the Razorpay dashboard delivery logs. If it stays stuck, contact technical support.',
            details: { count: n, events: rows.map((r) => ({ event_type: r.event_type, event_id: r.event_id })) },
          }),
        ];
      }
      return [
        finding({
          key: 'payments.webhook_claims',
          category: 'Payments',
          title: 'Payment webhook ledger is clear',
          severity: 'info',
          status: 'ok',
          summary: `No unprocessed payment webhook events are waiting. ${recent[0]?.n ?? 0} event(s) were processed in the last 24 hours.`,
          impact: 'No impact.',
          action: 'No action needed.',
          details: { unprocessed: 0, processedLast24h: recent[0]?.n ?? 0 },
        }),
      ];
    });

    // 3b) D-056 automatic refund safeguard: retry every due stuck-capture refund, then report what is
    // still waiting. Retail (non-refund) rows are never touched here.
    await runCheck('auto_refunds', sql, runId, findings, logs, async ({ log }) => {
      const swept = await runDueAutoRefunds(20);
      const counts = await getAutoRefundCounts();
      await log('info', 'tool.payments.auto_refunds', 'Swept due automatic refunds for stuck captured payments.', {
        swept,
        counts,
      });
      const manual = counts.manual + counts.exhausted;
      if (manual > 0) {
        return [
          finding({
            key: 'payments.auto_refund_manual',
            category: 'Payments',
            title: 'Automatic refunds need manual review',
            severity: 'critical',
            status: 'unresolved',
            summary: `${manual} stuck captured payment(s) could not be refunded automatically and need a manual refund.`,
            impact: 'A customer paid online, did not get a membership, and the automatic refund has stopped retrying.',
            action: 'Open Razorpay Dashboard > Payments or Refunds, find the payment using the reference in the Payments tab, complete the refund to the original payment method, and record it. Do not activate a membership for a refunded payment.',
            details: { counts, swept },
          }),
        ];
      }
      if (counts.retrying > 0) {
        return [
          finding({
            key: 'payments.auto_refund_retrying',
            category: 'Payments',
            title: 'Some automatic refunds are still retrying',
            severity: 'warning',
            status: 'unresolved',
            summary: `${counts.retrying} stuck captured payment(s) could not be refunded on the last try and are queued for automatic retry.`,
            impact: 'The customer is waiting for a refund. The system keeps retrying automatically from the status page, payment webhooks and this daily check.',
            action: 'If this is still shown after another day, open Razorpay Dashboard > Payments and check the payment. Never activate a membership for a payment that is pending refund.',
            details: { counts, swept },
          }),
        ];
      }
      if (counts.inProgress > 0 || counts.pending > 0) {
        return [
          finding({
            key: 'payments.auto_refund_in_progress',
            category: 'Payments',
            title: 'Automatic refunds are in progress',
            severity: 'info',
            status: 'ok',
            summary: `${counts.pending} automatic refund(s) are waiting for Razorpay to finish processing. No action is needed unless this stays for several days.`,
            impact: 'No membership was activated for these payments; the full captured amount is being returned to the original payment method.',
            action: 'No action needed. Razorpay refund webhooks finish the record automatically.',
            details: { counts, swept },
          }),
        ];
      }
      return [
        finding({
          key: 'payments.auto_refund_in_progress',
          category: 'Payments',
          title: 'No automatic refunds are waiting',
          severity: 'info',
          status: 'ok',
          summary: 'No stuck captured payment is waiting for an automatic refund.',
          impact: 'No impact.',
          action: 'No action needed.',
          details: { counts, swept },
        }),
      ];
    });

    // 4) Captured ONLINE payments linked to a membership that is not active/recently expired/refunded.
    // Offline desk payments are entered by an admin and may intentionally stay as anonymous ledger
    // rows after a member is purged (membership_id set null by the purge function), so they are not
    // treated as a gateway capture without a membership.
    await runCheck('payment_consistency', sql, runId, findings, logs, async ({ log }) => {
      const rows = await sql<
        { razorpay_order_id: string | null; razorpay_payment_id: string | null; amount_inr: number; verified_at: string | null; membership_status: string | null }[]
      >`
        select p.razorpay_order_id, p.razorpay_payment_id, p.amount_inr, p.verified_at::text,
               m.status as membership_status
        from public.payments p
        left join public.memberships m on m.id = p.membership_id
        where p.gateway in ('razorpay', 'mock')
          and p.status = 'captured'
          and p.verified_at is not null
          and p.verified_at > now() - interval '30 days'
          and (m.id is null or m.status not in ('active', 'expiring', 'expired', 'refunded'))
        order by p.verified_at desc
        limit 5
      `;
      await log('info', 'tool.payments.consistency', 'Checked recent captured payments against membership status.', { anomalies: rows.length });
      if (rows.length) {
        return [
          finding({
            key: 'payments.captured_without_active_membership',
            category: 'Payments',
            title: 'A captured online payment needs membership review',
            severity: 'critical',
            status: 'unresolved',
            summary: `${rows.length} recent captured online payment(s) are linked to a membership that is not active, expired or refunded.`,
            impact: 'A customer may have paid online without receiving an active membership. This needs a person to check and either activate or refund it.',
            action: 'No automatic change, because changing financial or membership records without review is not safe. Open Payments and Memberships, verify the payment, then fix it manually.',
            details: {
              examples: rows.map((r) => ({
                order_id: r.razorpay_order_id,
                payment_id: r.razorpay_payment_id,
                amount_inr: r.amount_inr,
                membership_status: r.membership_status,
              })),
            },
          }),
        ];
      }
      return [
        finding({
          key: 'payments.captured_without_active_membership',
          category: 'Payments',
          title: 'Captured online payments match active memberships',
          severity: 'info',
          status: 'ok',
          summary: 'No recent captured online payment is linked to a missing or inactive membership. Offline desk payments kept as anonymous ledger rows after a member purge are not counted here.',
          impact: 'No impact.',
          action: 'No action needed.',
        }),
      ];
    });

    // 5) Safe self-fix: close memberships that are still active after their expiry date.
    await runCheck('memberships', sql, runId, findings, logs, async ({ sql: db, log }) => {
      const expired = await db<{ id: string }[]>`
        select id from public.memberships
        where status in ('active', 'expiring') and expiry_date is not null and expiry_date < current_date
        order by expiry_date asc limit 200
      `;
      if (!expired.length) {
        return [
          finding({
            key: 'memberships.expired_active',
            category: 'Memberships',
            title: 'Membership statuses are up to date',
            severity: 'info',
            status: 'ok',
            summary: 'No active membership is past its expiry date.',
            impact: 'No impact.',
            action: 'No action needed.',
          }),
        ];
      }
      try {
        const updated = await db<{ id: string }[]>`
          update public.memberships
          set status = 'expired', updated_at = now()
          where status in ('active', 'expiring') and expiry_date is not null and expiry_date < current_date
          returning id
        `;
        const fixedCount = updated.length;
        await log('info', 'fix.expire_past_memberships', `Safe fix applied to ${fixedCount} expired membership(s).`, { fix: 'expire_past_memberships', count: fixedCount });
        return [
          finding({
            key: 'memberships.expired_active',
            category: 'Memberships',
            title: 'Expired memberships were closed automatically',
            severity: 'warning',
            status: 'fixed',
            summary: `${fixedCount} membership(s) had passed their expiry date but were still marked active. Mechanic has marked them as expired.`,
            impact: 'Before this fix they could appear active even though their paid period had ended.',
            action: `Safe self-fix applied: ${fixedCount} expired membership(s) marked expired. The change is recorded in the audit log.`,
            details: { fix: 'expire_past_memberships', fixedCount },
          }),
        ];
      } catch (err) {
        await log('error', 'fix.expire_past_memberships', 'Safe fix failed.', { error: errText(err) });
        return [
          finding({
            key: 'memberships.expired_active',
            category: 'Memberships',
            title: 'Expired memberships need attention',
            severity: 'critical',
            status: 'unresolved',
            summary: `${expired.length} membership(s) are past their expiry date and are still marked active, and the safe automatic update did not complete.`,
            impact: 'Those memberships may appear active even though their paid period has ended.',
            action: 'The safe automatic fix failed and made no changes. Review the Memberships tab manually and contact technical support if it keeps failing.',
            details: { count: expired.length, error: errText(err) },
          }),
        ];
      }
    });

    // 6) Admin accounts and permissions.
    await runCheck('admins', sql, runId, findings, logs, async ({ log }) => {
      const admins = await sql<{ id: string; email: string | null }[]>`
        select id, email from public.profiles where role = 'admin' and deleted_at is null
      `;
      const perms = await sql<{ admin_id: string }[]>`select admin_id from public.admin_permissions`;
      const adminIds = new Set(admins.map((a) => a.id));
      const permIds = new Set(perms.map((p) => p.admin_id));
      const withoutPerms = admins.filter((a) => !permIds.has(a.id));
      await log('info', 'tool.auth.admins', 'Checked active admin accounts and permission rows.', { admins: admins.length, withoutPermissionRows: withoutPerms.length });
      if (!admins.length) {
        return [
          finding({
            key: 'auth.admin_accounts',
            category: 'Auth',
            title: 'No active admin account was found',
            severity: 'critical',
            status: 'unresolved',
            summary: 'The database has no active admin profile, so nobody can sign in to the admin dashboard.',
            impact: 'Staff cannot manage members, payments, plans or updates until an admin account exists.',
            action: 'No automatic change, because creating admin accounts without the owner is not safe. Use the admin account setup process or contact technical support.',
            details: { activeAdmins: 0, orphanPermissionRows: perms.filter((p) => !adminIds.has(p.admin_id)).length },
          }),
        ];
      }
      if (withoutPerms.length) {
        return [
          finding({
            key: 'auth.admin_permissions',
            category: 'Auth',
            title: 'Admin permission rows are missing for some accounts',
            severity: 'warning',
            status: 'unresolved',
            summary: `${withoutPerms.length} active admin account(s) do not have a saved permission row.`,
            impact: 'Those accounts fall back to the conservative default staff permissions until repaired. This is not changed automatically because it changes who can access what.',
            action: 'No automatic change. Review the Admins tab or contact technical support to repair the permission rows.',
            details: { activeAdmins: admins.length, missingPermissionRows: withoutPerms.length },
          }),
        ];
      }
      return [
        finding({
          key: 'auth.admin_accounts',
          category: 'Auth',
          title: 'Admin accounts and permissions are in order',
          severity: 'info',
          status: 'ok',
          summary: `${admins.length} active admin account(s) found, each with a permission row.`,
          impact: 'No impact.',
          action: 'No action needed.',
          details: { activeAdmins: admins.length },
        }),
      ];
    });

    // 7) Auth configuration + member registry consistency.
    await runCheck('auth_registry', sql, runId, findings, logs, async ({ log }) => {
      const missingConfig: string[] = [];
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL) missingConfig.push('NEXT_PUBLIC_SUPABASE_URL');
      if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) missingConfig.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missingConfig.push('SUPABASE_SERVICE_ROLE_KEY');
      if (!process.env.DATABASE_URL) missingConfig.push('DATABASE_URL');
      if (missingConfig.length) {
        return [
          finding({
            key: 'auth.config',
            category: 'Auth',
            title: 'Login configuration is incomplete',
            severity: 'critical',
            status: 'unresolved',
            summary: `Some server settings needed for member and admin sign-in are missing: ${missingConfig.join(', ')}.`,
            impact: 'Some or all sign-in, sign-up, password reset or admin actions may fail.',
            action: 'No automatic change. Add the missing settings in the hosting environment and redeploy.',
            details: { missing: missingConfig },
          }),
        ];
      }
      const activeNoUser = await sql<{ n: number }[]>`select count(*)::int as n from public.account_registry where status = 'active' and user_id is null`;
      const unregistered = await sql<{ n: number }[]>`
        select count(*)::int as n from public.profiles p
        where p.deleted_at is null
          and not exists (select 1 from public.account_registry r where r.user_id = p.id and r.status = 'active')
      `;
      const a = activeNoUser[0]?.n ?? 0;
      const b = unregistered[0]?.n ?? 0;
      await log('info', 'tool.auth.registry', 'Checked sign-in configuration and account registry links.', { missingConfig: 0, registryActiveWithoutUser: a, unregisteredProfiles: b });
      if (a > 0 || b > 0) {
        return [
          finding({
            key: 'auth.registry_links',
            category: 'Auth',
            title: 'Some sign-in records are not linked correctly',
            severity: 'warning',
            status: 'unresolved',
            summary: `${a} active registry entr${a === 1 ? 'y has' : 'ies have'} no linked login, and ${b} profile(s) are not linked to an active registry entry.`,
            impact: 'The affected people may be unable to sign in or use their member/admin account.',
            action: 'No automatic change, because edits to account access need review. Check Members and Admins, then contact technical support if the counts stay above zero.',
            details: { registryActiveWithoutUser: a, unregisteredProfiles: b },
          }),
        ];
      }
      return [
        finding({
          key: 'auth.registry_links',
          category: 'Auth',
          title: 'Login configuration and account registry are consistent',
          severity: 'info',
          status: 'ok',
          summary: 'Sign-in settings are present and every active login is linked to the account registry.',
          impact: 'No impact.',
          action: 'No action needed.',
          details: { registryActiveWithoutUser: 0, unregisteredProfiles: 0 },
        }),
      ];
    });

    // 8) Public membership content.
    await runCheck('content', sql, runId, findings, logs, async ({ log }) => {
      const plans = await sql<{ slug: string }[]>`
        select slug from public.membership_plans
        where active = true and terms_status = 'VERIFIED' and price_inr is not null and duration_months is not null
          and (publish_at is null or publish_at <= now())
      `;
      await log('info', 'tool.content.plans', 'Checked verified public membership plans.', { plans: plans.length });
      if (!plans.length) {
        return [
          finding({
            key: 'content.plans',
            category: 'Content',
            title: 'No verified membership plans are live',
            severity: 'critical',
            status: 'unresolved',
            summary: 'No active, verified membership plan with a price and duration was found.',
            impact: 'The Membership page and checkout have nothing to sell online, so customers cannot join.',
            action: 'No automatic change. Review the Plans tab, verify the plan details and mark at least one plan active.',
            details: { verifiedPlans: 0 },
          }),
        ];
      }
      return [
        finding({
          key: 'content.plans',
          category: 'Content',
          title: 'Membership plans are published',
          severity: 'info',
          status: 'ok',
          summary: `${plans.length} verified, active membership plan(s) are available to customers.`,
          impact: 'No impact.',
          action: 'No action needed.',
          details: { verifiedPlans: plans.length, slugs: plans.map((p) => p.slug) },
        }),
      ];
    });

    // 9) Read-only activity snapshot + unusual lead spike alert.
    await runCheck('analytics', sql, runId, findings, logs, async ({ log }) => {
      const rows = await sql<
        {
          leads: number;
          trials: number;
          enquiries: number;
          active_memberships: number;
          captured_payments: number;
          leads_last_hour: number;
          leads_last_24h: number;
        }[]
      >`
        select
          (select count(*)::int from public.leads) as leads,
          (select count(*)::int from public.trials) as trials,
          (select count(*)::int from public.enquiries) as enquiries,
          (select count(*)::int from public.memberships where status in ('active', 'expiring')) as active_memberships,
          (select count(*)::int from public.payments where status = 'captured') as captured_payments,
          (select count(*)::int from public.leads where created_at > now() - interval '1 hour') as leads_last_hour,
          (select count(*)::int from public.leads where created_at > now() - interval '24 hours') as leads_last_24h
      `;
      const c = rows[0];
      await log('info', 'tool.analytics.snapshot', 'Read activity totals (read-only).', c || null);
      if (!c) throw new Error('activity snapshot returned no row');
      const out: MechanicFinding[] = [
        finding({
          key: 'analytics.activity_snapshot',
          category: 'Analytics',
          title: 'Activity snapshot looks normal',
          severity: 'info',
          status: 'ok',
          summary: `Totals: ${c.leads} leads, ${c.trials} trials, ${c.enquiries} enquiries, ${c.active_memberships} active memberships, ${c.captured_payments} captured payments. Last 24h: ${c.leads_last_24h} leads.`,
          impact: 'No impact. This is a read-only snapshot; no fake activity was created.',
          action: 'No action needed.',
          details: c as unknown as Record<string, unknown>,
        }),
      ];
      if (c.leads_last_hour > 30) {
        out.push(
          finding({
            key: 'analytics.lead_spike',
            category: 'Analytics',
            title: 'Unusual lead spike detected',
            severity: 'warning',
            status: 'unresolved',
            summary: `${c.leads_last_hour} leads arrived in the last hour, which is higher than the usual pace.`,
            impact: 'The form could be receiving spam or bot submissions, or a promotion could be running. It is worth checking the Leads tab.',
            action: 'No automatic change. Review recent leads and consider whether any are spam.',
            details: { leadsLastHour: c.leads_last_hour, leadsLast24h: c.leads_last_24h },
          }),
        );
      }
      return out;
    });

    // 10) AI guide and scheduler configuration.
    await runCheck('site_config', sql, runId, findings, logs, async ({ log }) => {
      const out: MechanicFinding[] = [];
      const freeAi = freeAiConfigured();
      const cron = Boolean(process.env.CRON_SECRET);
      await log('info', 'tool.site.config', 'Checked Guide and scheduler configuration presence.', { freeAi, cron });
      if (freeAi) {
        out.push(
          finding({
            key: 'guide.freeai_config',
            category: 'AI Guide',
            title: 'AI Guide model key is configured',
            severity: 'info',
            status: 'ok',
            summary: 'The FreeAI model key is present, so T3 Guide can generate full AI answers. The key value is never shown or logged.',
            impact: 'No impact.',
            action: 'No action needed.',
          }),
        );
      } else {
        out.push(
          finding({
            key: 'guide.freeai_config',
            category: 'AI Guide',
            title: 'AI Guide model key is missing',
            severity: 'warning',
            status: 'unresolved',
            summary: 'FREEAI_API_KEY is not set in this environment, so T3 Guide will fall back to basic excerpts instead of full AI answers.',
            impact: 'The guide bubble still opens, but answers will be shorter and less flexible until the key is added.',
            action: 'No automatic change. Add FREEAI_API_KEY to the hosting environment and redeploy, then run the check again.',
          }),
        );
      }
      if (cron) {
        out.push(
          finding({
            key: 'mechanic.cron_config',
            category: 'Mechanic',
            title: 'Daily Mechanic schedule is protected',
            severity: 'info',
            status: 'ok',
            summary: 'CRON_SECRET is present. The scheduled daily check at 07:30 IST can authenticate with Vercel Cron.',
            impact: 'No impact.',
            action: 'No action needed.',
          }),
        );
      } else {
        out.push(
          finding({
            key: 'mechanic.cron_config',
            category: 'Mechanic',
            title: 'Daily Mechanic schedule cannot authenticate yet',
            severity: 'warning',
            status: 'unresolved',
            summary: 'CRON_SECRET is not set, so the scheduled daily check route will refuse requests and only manual checks will work.',
            impact: 'The automatic daily health check will not run until the secret is configured and the project is redeployed.',
            action: 'No automatic change. Add CRON_SECRET to the hosting environment and redeploy. Manual Run system check works now.',
          }),
        );
      }
      return out;
    });

    const stats = summarizeFindings(findings);
    const aiSummary = await maybeAiSummary(sql, runId, trigger, findings, logs).catch(() => null);
    const durationMs = Date.now() - started;

    // Persist findings.
    for (const f of findings) {
      try {
        await sql`
          insert into public.mechanic_findings (run_id, check_key, category, title, severity, status, summary, impact, action_taken, details)
          values (
            ${runId}, ${f.check_key}, ${f.category}, ${f.title}, ${f.severity}, ${f.status}, ${f.summary},
            ${f.impact}, ${f.action_taken}, ${f.details ? sql.json(f.details as never) : null}
          )
        `;
      } catch (err) {
        await writeLog(sql, runId, { level: 'error', tool: 'tool.mechanic.persist_finding', message: 'Could not save one finding.', data: { key: f.check_key, error: errText(err) } }, logs);
      }
    }

    const finished_at = new Date().toISOString();
    const updated = await sql<{ created_at: string; finished_at: string }[]>`
      update public.mechanic_runs
      set status = ${stats.runStatus}, headline = ${stats.headline}, summary = ${stats.summary}, ai_summary = ${aiSummary},
          checks_run = ${findings.length}, ok_count = ${stats.ok}, fixed_count = ${stats.fixed}, unresolved_count = ${stats.unresolved},
          duration_ms = ${durationMs}, finished_at = now()
      where id = ${runId}
      returning created_at::text, finished_at::text
    `;

    if (stats.fixed > 0) {
      await audit(sql, 'mechanic.fix', runId, { fixed: stats.fixed, keys: findings.filter((f) => f.status === 'fixed').map((f) => f.check_key) });
    }
    if (stats.unresolved > 0) {
      await audit(sql, 'mechanic.alert', runId, {
        unresolved: stats.unresolved,
        keys: findings.filter((f) => f.status === 'unresolved').map((f) => f.check_key),
        headline: stats.headline,
      });
    }
    await writeLog(sql, runId, { level: stats.unresolved > 0 ? 'warn' : 'info', tool: 'mechanic.run.complete', message: stats.summary, data: { status: stats.runStatus, checks: findings.length, ok: stats.ok, fixed: stats.fixed, unresolved: stats.unresolved, durationMs } }, logs);
    await writeLog(sql, runId, { level: 'info', tool: 'mechanic.tool_calls', message: `Recorded ${logs.length} tool/check log entries for this run.`, data: { logEntries: logs.length } }, logs);

    const run: MechanicRun = {
      id: runId,
      trigger,
      actor_email: actorEmail,
      status: stats.runStatus,
      headline: stats.headline,
      summary: stats.summary,
      ai_summary: aiSummary,
      checks_run: findings.length,
      ok_count: stats.ok,
      fixed_count: stats.fixed,
      unresolved_count: stats.unresolved,
      duration_ms: durationMs,
      error: null,
      created_at: updated[0]?.created_at || createdAt,
      finished_at: updated[0]?.finished_at || finished_at,
    };
    return { persisted: true, run, findings };
  } catch (err) {
    // Last-resort: record the failed run so the admin sees something actionable.
    const error = errText(err);
    const durationMs = Date.now() - started;
    const failedFinding = finding({
      key: 'mechanic.run_failed',
      category: 'System',
      title: 'The Mechanic check stopped unexpectedly',
      severity: 'critical',
      status: 'unresolved',
      summary: 'Mechanic could not finish this health check because of an unexpected error.',
      impact: 'Some systems were not checked in this run, so an issue could be missed until the next run.',
      action: 'No changes were made by the failed part. The error was recorded for technical review; try Run system check again.',
      details: { error },
    });
    const stats = summarizeFindings([...findings, failedFinding]);
    try {
      await sql`
        update public.mechanic_runs
        set status = 'failed', headline = 'Mechanic check failed', summary = ${'The check stopped unexpectedly. Run it again or review the logs.'},
            checks_run = ${findings.length + 1}, ok_count = ${stats.ok}, fixed_count = ${stats.fixed}, unresolved_count = ${stats.unresolved + 1},
            duration_ms = ${durationMs}, error = ${error}, finished_at = now()
        where id = ${runId}
      `;
      await audit(sql, 'mechanic.alert', runId, { failed: true, error });
      await writeLog(sql, runId, { level: 'error', tool: 'mechanic.run_failed', message: error }, logs);
    } catch {
      /* ignore */
    }
    return {
      persisted: true,
      run: {
        id: runId,
        trigger,
        actor_email: actorEmail,
        status: 'failed',
        headline: 'Mechanic check failed',
        summary: 'The check stopped unexpectedly. Run it again or review the logs.',
        ai_summary: null,
        checks_run: findings.length + 1,
        ok_count: stats.ok,
        fixed_count: stats.fixed,
        unresolved_count: stats.unresolved + 1,
        duration_ms: durationMs,
        error,
        created_at: createdAt,
        finished_at: new Date().toISOString(),
      },
      findings: [...findings, failedFinding],
    };
  }
}

function normalizeRunRow(r: Record<string, unknown>): MechanicRun {
  return {
    id: (r.id as string) ?? null,
    trigger: r.trigger as MechanicTrigger,
    actor_email: (r.actor_email as string | null) ?? null,
    status: r.status as MechanicRunStatus,
    headline: (r.headline as string) || '',
    summary: (r.summary as string) || '',
    ai_summary: (r.ai_summary as string | null) ?? null,
    checks_run: Number(r.checks_run || 0),
    ok_count: Number(r.ok_count || 0),
    fixed_count: Number(r.fixed_count || 0),
    unresolved_count: Number(r.unresolved_count || 0),
    duration_ms: Number(r.duration_ms || 0),
    error: (r.error as string | null) ?? null,
    created_at: String(r.created_at || ''),
    finished_at: (r.finished_at as string | null) ?? null,
  };
}

/** Admin dashboard payload: latest run + findings, recent run history, config and recent guide logs. */
export async function getMechanicDashboard(): Promise<MechanicDashboardResponse> {
  const sql = getSql();
  const runRows = await sql<Record<string, unknown>[]>`
    select id, trigger, actor_email, status, headline, summary, ai_summary, checks_run, ok_count, fixed_count, unresolved_count,
           duration_ms, error, created_at::text as created_at, finished_at::text as finished_at
    from public.mechanic_runs
    order by created_at desc
    limit 10
  `;
  const runs = runRows.map(normalizeRunRow);
  let latest: MechanicDashboardResponse['latest'] = null;
  if (runs[0]?.id) {
    const findingRows = await sql<Record<string, unknown>[]>`
      select id, check_key, category, title, severity, status, summary, impact, action_taken, details, created_at::text as created_at
      from public.mechanic_findings
      where run_id = ${runs[0].id}
      order by
        case status when 'unresolved' then 0 when 'fixed' then 1 else 2 end,
        case severity when 'critical' then 0 when 'warning' then 1 else 2 end,
        created_at asc
    `;
    latest = {
      run: runs[0],
      findings: findingRows.map((r) => ({
        id: r.id as string,
        check_key: r.check_key as string,
        category: r.category as string,
        title: r.title as string,
        severity: r.severity as MechanicSeverity,
        status: r.status as MechanicFindingStatus,
        summary: r.summary as string,
        impact: (r.impact as string) || '',
        action_taken: (r.action_taken as string) || '',
        details: (r.details as Record<string, unknown> | null) ?? null,
        created_at: r.created_at as string,
      })),
    };
  }
  let guideLogs: MechanicGuideLog[] = [];
  try {
    const logRows = await sql<Record<string, unknown>[]>`
      select id, role, path, question, reply, emotion, model, latency_ms, cache_hit, blocked, fallback, created_at::text as created_at
      from public.guide_logs
      order by created_at desc
      limit 12
    `;
    guideLogs = logRows.map((r) => ({
      id: r.id as string,
      role: r.role as string,
      path: (r.path as string) || '',
      question: (r.question as string) || '',
      reply: (r.reply as string) || '',
      emotion: (r.emotion as string) || 'idle',
      model: (r.model as string) || '',
      latency_ms: Number(r.latency_ms || 0),
      cache_hit: Boolean(r.cache_hit),
      blocked: Boolean(r.blocked),
      fallback: Boolean(r.fallback),
      created_at: String(r.created_at || ''),
    }));
  } catch {
    guideLogs = [];
  }
  return { ok: true, latest, runs, config: mechanicConfig(), guideLogs };
}
