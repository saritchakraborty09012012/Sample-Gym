# Confidential single-use website preview

This implementation uses a **branch-scoped preview deployment in the existing Vercel project**. It does not change the production deployment or production environment variables.

## 1. Preview deployment

The branch `feature/confidential-single-use-preview` is configured with preview-only environment variables:

- `PREVIEW_MODE=1`
- `PREVIEW_SESSION_SECRET` (sensitive, branch-scoped)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The production deployment does not receive `PREVIEW_MODE`; its normal public behaviour remains unchanged. The preview deployment is read-only: non-GET/HEAD/OPTIONS requests are rejected, scheduled cron GET endpoints are blocked, and Meta Pixel, Conversions API client tracking, and the interactive T3 Guide are disabled.

The preview uses the website's static fallback content where database-backed public data is unavailable. Do not add the production database URL, service-role key, Razorpay credentials, Meta CAPI token, cron secret, or WhatsApp credentials to this preview environment.

## 2. Apply the database migration

The one-time invitation registry must be added to the existing Supabase project. From the project folder, after configuring your existing database connection locally, run:

```bash
npm run db:migrate
```

This applies `0010_confidential_preview_invites.sql`. It creates a small invitation table and an atomic redemption function; it does not modify existing gym/member/payment records. Raw invitation tokens are never stored, only SHA-256 hashes.

## 3. Create the invitation

Set `PREVIEW_PUBLIC_URL` in local `.env.local` to the exact Vercel preview deployment origin (without a path or trailing slash). Then run:

```bash
npm run preview:link -- --expires-in-hours=20
```

The script prints a one-time invitation URL. Send it privately. A GET request, page refresh, or link-preview crawler does not consume the invitation. It is consumed only when the recipient presses **VIEW WEBSITE**.

## 4. Vercel deployment protection

The existing Vercel project has SSO protection enabled for deployment URLs. A client who is not signed into your Vercel team cannot use the plain deployment URL.

After creating the invitation, create a Vercel share link for the **exact invitation URL** using the connected Vercel integration's Share deployment action. Preserve the `_vercel_share` query parameter when sharing the URL. Newly created Vercel share links expire after about 23 hours, so the invitation above is set to expire after 20 hours. The app's own one-time token is still consumed only by the explicit VIEW WEBSITE action.

## 5. Access behaviour and limitations

- One successful redemption creates one browser session lasting four hours.
- Refresh and in-site navigation work within that browser session.
- The invitation cannot create a second session after redemption.
- This is access control, not DRM: screenshots, screen recordings, photographs, and manual copying cannot be prevented.
- The invitation and Vercel share URL are bearer credentials. Anyone who redeems the invitation first gets the single allowed session, so send it only to the intended recipient.
- The production site remains public as before. This protects the branch-preview URL; it does not make the already-public production website private.
