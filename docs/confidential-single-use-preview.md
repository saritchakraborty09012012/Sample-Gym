# Confidential single-use preview access wall

This branch adds one thing in front of the existing Club T3 GYM website: a confidential preview wall. It does not change pages, UI, tracking, T3 Guide, payments, forms, admin, member management, CRUD, cron jobs, webhooks or production.

## How it works

- `PREVIEW_MODE=1` turns the wall on. Without it (including production), `proxy.ts` calls `NextResponse.next()` and nothing changes.
- Every page, public asset and API route needs a valid signed `t3_preview_session` cookie, except:
  - `GET /preview/<token>`: invitation landing page. Viewing it never consumes the invitation.
  - `POST /api/preview/redeem`: consumes the invitation atomically and sets the session cookie.
  - `/api/payments/webhook`, `/api/cron/mechanic`, `/api/cron/log-retention`: machine endpoints that authenticate themselves and cannot carry a browser cookie.
- The database stores only SHA-256 token hashes in `public.preview_invites`. `redeem_preview_invite` updates `redeemed_at` in one atomic statement, so only the first redeem can succeed.
- A successful redeem sets an HMAC-SHA256 signed, HttpOnly, SameSite=Lax cookie for **4 hours**. Refresh, client-side navigation, AI chat, payments, forms, admin login, member management and every CRUD action then work normally until the cookie expires.
- The invitation is a bearer credential: whoever redeems it first gets the one session. After redemption the link is dead for everyone, including the original recipient in another browser. After the 4-hour session expires, a fresh invitation is required.

## Environment (preview branch only)

Set these in Vercel for the preview branch (not Production):

- `PREVIEW_MODE=1`
- `PREVIEW_SESSION_SECRET` (32+ random characters; rotating it ends all active preview sessions)
- The same application environment variables production uses, so every existing feature works: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, FreeAI variables, Razorpay variables, `CRON_SECRET`, etc.
- `NEXT_PUBLIC_SITE_URL` set to the bare preview origin so canonical/OG/reset links stay on the preview deployment.

Production must never receive `PREVIEW_MODE=1`.

## Database migration

`supabase/migrations/0010_confidential_preview_invites.sql` creates the invitation table and redeem functions, and `0011_preview_invites_service_role.sql` lets the server-only invitation issuer insert rows. Apply both once with:

```bash
npm run db:migrate
```

The migration adds only access-wall objects; it does not touch any gym, member, payment, admin or content data.

## Creating invitations

```bash
npm run preview:link -- --base-url=https://your-preview-origin.vercel.app --expires-in-hours=24 --name=client
```

`--base-url` falls back to `PREVIEW_PUBLIC_URL`. The script uses `SUPABASE_SERVICE_ROLE_KEY` from `.env.local`, inserts only the token hash, and prints the one-time URL.

If the Vercel deployment has Deployment Protection enabled, wrap the exact invitation URL in a Vercel Share link (preserving the token path and the `_vercel_share` query parameter). The share link is only the transport; the one-time token is still consumed only by pressing **Open private preview**.

## Limitations

- Access control cannot prevent screenshots, screen recording or copying by someone who already has a valid session.
- Sharing the invitation before it is redeemed lets the first person who presses the button claim it. Send each link privately to its intended recipient.
- Sharing a cookie or an already-authenticated browser profile is equivalent to sharing the session and is outside what a link-based wall can prevent.