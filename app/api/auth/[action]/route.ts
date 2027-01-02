import { z } from 'zod';
import { getSql } from '@/lib/db';
import { json } from '@/lib/http';
import { getServiceSupabase } from '@/lib/supabase-admin';
import { clientIp, limitedResponse, rateLimit } from '@/lib/rate-limit';
import {
  ACCOUNT_KINDS,
  dobProblem,
  isValidEmail,
  normalizeEmail,
  passwordProblem,
  phoneDigits10,
  wrongKindMessage,
  type AccountKind,
} from '@/lib/account-rules';

export const dynamic = 'force-dynamic';

const checkSchema = z.object({ email: z.string().max(200), kind: z.enum(ACCOUNT_KINDS) });
const setupSchema = z.object({
  email: z.string().max(200),
  kind: z.enum(ACCOUNT_KINDS),
  date_of_birth: z.string().max(20),
  password: z.string().max(200),
  /** Member sign-up: the mobile number registered with the gym (proves more than knowing an email). */
  phone: z.string().max(20).optional().or(z.literal('')),
});

type RegistryRow = {
  id: string;
  email: string;
  kind: AccountKind;
  full_name: string | null;
  phone: string | null;
  photo_url: string | null;
  is_super_admin: boolean;
  permissions: unknown;
  status: 'pending' | 'active' | 'removed';
  user_id: string | null;
  restore_until: string | null;
};

/** Runs the 30-day purge opportunistically; never blocks the request when pg_cron already ran it. */
async function lazyPurge(sql: ReturnType<typeof getSql>) {
  try {
    await sql`select public.t3_purge_removed_accounts()`;
  } catch (err) {
    console.warn('[api/auth] lazy purge skipped:', err instanceof Error ? err.message : err);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const ip = clientIp(req);
  const { action } = await ctx.params;
  if (action !== 'check-email' && action !== 'setup') {
    return json({ ok: false, error: 'Unknown action' }, 404);
  }

  const rl = rateLimit(`auth:${action}:${ip}`, action === 'setup' ? 20 : 60, 10 * 60 * 1000);
  if (!rl.ok) return limitedResponse(rl.retryAfter);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid request body' }, 400);
  }

  const sql = getSql();
  try {
    await lazyPurge(sql);

    if (action === 'check-email') {
      const parsed = checkSchema.safeParse(body);
      if (!parsed.success) return json({ ok: false, error: 'Enter a valid email address.' }, 400);
      const email = normalizeEmail(parsed.data.email);
      const kind = parsed.data.kind;
      if (!isValidEmail(email)) return json({ ok: false, error: 'Enter a valid email address.' }, 400);

      const rows = await sql<RegistryRow[]>`
        select id, email, kind, full_name, phone, photo_url, is_super_admin, permissions, status, user_id, restore_until::text
        from public.account_registry where email = ${email} limit 1`;
      const row = rows[0];
      if (!row) return json({ ok: true, state: 'not_registered' });
      if (row.kind !== kind) return json({ ok: true, state: 'wrong_kind', actual_kind: row.kind });
      if (row.status === 'removed') return json({ ok: true, state: 'removed', restore_until: row.restore_until });
      if (row.status === 'active' && row.user_id) return json({ ok: true, state: 'active' });
      // Pending: do not echo the stored name (PII) to an unauthenticated caller who only typed an email.
      return json({ ok: true, state: 'pending' });
    }

    // action === 'setup'
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) return json({ ok: false, error: 'Check the form and try again.' }, 400);
    const email = normalizeEmail(parsed.data.email);
    const { kind, date_of_birth: dob, password } = parsed.data;
    if (!isValidEmail(email)) return json({ ok: false, error: 'Enter a valid email address.' }, 400);
    const dobErr = dobProblem(dob);
    if (dobErr) return json({ ok: false, error: dobErr }, 400);
    const pwErr = passwordProblem(password);
    if (pwErr) return json({ ok: false, error: pwErr }, 400);

    const rows = await sql<RegistryRow[]>`
      select id, email, kind, full_name, phone, photo_url, is_super_admin, permissions, status, user_id, restore_until::text
      from public.account_registry where email = ${email} limit 1`;
    const row = rows[0];
    if (!row) {
      return json({ ok: false, code: 'not_registered', error: 'This email is not registered yet. Ask the gym admin to add it first.' }, 403);
    }
    if (row.kind !== kind) {
      return json({ ok: false, code: 'wrong_kind', error: wrongKindMessage(row.kind, kind) }, 403);
    }
    if (row.status === 'active' || row.user_id) {
      return json({ ok: false, code: 'already_active', error: 'This email already has an account. Please log in instead.' }, 409);
    }
    if (row.status === 'removed') {
      return json({ ok: false, code: 'removed', error: 'This account was removed by the gym. Ask the gym to restore it within the 30-day window.' }, 409);
    }

    // Member sign-up must match the mobile number the gym has on file (email alone is not proof that the
    // person signing up is the invited member; guest purchases are claimed on email + phone match).
    const providedPhone = phoneDigits10(parsed.data.phone || '');
    const registeredPhone = phoneDigits10(row.phone || '');
    let phoneForProfile: string | null = row.phone || null;
    if (kind === 'member') {
      if (registeredPhone) {
        if (providedPhone !== registeredPhone) {
          return json(
            {
              ok: false,
              code: 'phone_mismatch',
              error: 'The mobile number does not match the one registered with the gym. Use the number you gave the gym, or ask the desk to update it.',
            },
            403,
          );
        }
        phoneForProfile = registeredPhone;
      } else {
        if (!/^[6-9]\d{9}$/.test(providedPhone)) {
          return json({ ok: false, code: 'phone_required', error: 'Enter the 10-digit mobile number you gave the gym.' }, 400);
        }
        phoneForProfile = providedPhone;
      }
    }

    const service = getServiceSupabase();
    if (!service) {
      return json({ ok: false, error: 'Account creation is not configured on this server yet.' }, 503);
    }

    const fullName = (row.full_name || '').trim() || email.split('@')[0];
    const { data: created, error: createErr } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone: phoneForProfile || '' },
    });
    if (createErr || !created.user) {
      const msg = createErr?.message || 'Could not create your account.';
      const code = /already|registered|exists/i.test(msg) ? 'already_active' : 'create_failed';
      return json({ ok: false, code, error: code === 'already_active' ? 'This email already has an account. Please log in instead.' : msg }, code === 'already_active' ? 409 : 400);
    }
    const userId = created.user.id;

    try {
      await sql.begin(async (tx) => {
        const claimed = await tx<{ id: string }[]>`
          update public.account_registry
          set status = 'active', user_id = ${userId}, date_of_birth = ${dob}, claimed_at = now(), updated_at = now()
          where id = ${row.id} and status = 'pending' and user_id is null
          returning id`;
        if (!claimed[0]) throw new Error('REGISTRY_RACE');

        // The on_auth_user_created trigger inserts a member profile; upgrade it to the registered role.
        await tx`
          insert into public.profiles (id, email, full_name, phone, role, date_of_birth, photo_url)
          values (${userId}, ${email}, ${fullName}, ${phoneForProfile}, ${kind}, ${dob}, ${row.photo_url || null})
          on conflict (id) do update set
            email = excluded.email,
            full_name = coalesce(public.profiles.full_name, excluded.full_name),
            phone = coalesce(public.profiles.phone, excluded.phone),
            role = excluded.role,
            date_of_birth = excluded.date_of_birth,
            photo_url = coalesce(public.profiles.photo_url, excluded.photo_url),
            updated_at = now()`;

        if (kind === 'admin') {
          const perms = row.is_super_admin ? [] : (row.permissions as string[] | null) || [];
          await tx`
            insert into public.admin_permissions (admin_id, is_super_admin, permissions)
            values (${userId}, ${row.is_super_admin}, ${tx.json(perms as never)})
            on conflict (admin_id) do update set is_super_admin = excluded.is_super_admin, permissions = excluded.permissions, updated_at = now()`;
        }

        // D-061: link the trainer profile row by email (trainer-only or trainer + admin accounts).
        await tx`
          update public.trainers
          set user_id = ${userId}, photo_url = coalesce(photo_url, ${row.photo_url || null}), updated_at = now()
          where lower(email) = ${email} and user_id is null`;

        const auditAction = kind === 'admin' ? 'admin.account_created' : kind === 'trainer' ? 'trainer.account_created' : 'member.account_created';
        await tx`
          insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, details)
          values (${userId}, ${email}, ${auditAction}, 'account_registry', ${row.id},
                  ${tx.json({ kind, via: 'signup' } as never)})`;
      });
    } catch (err) {
      // Roll back the auth user so the invite stays claimable.
      await service.auth.admin.deleteUser(userId).catch(() => undefined);
      if (err instanceof Error && err.message === 'REGISTRY_RACE') {
        return json({ ok: false, code: 'already_active', error: 'This email already has an account. Please log in instead.' }, 409);
      }
      throw err;
    }

    return json({ ok: true, email, kind });
  } catch (err) {
    console.error('[api/auth]', err);
    return json({ ok: false, error: 'Something went wrong. Please try again.' }, 500);
  }
}
