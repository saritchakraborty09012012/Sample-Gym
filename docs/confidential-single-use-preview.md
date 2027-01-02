# Confidential single-use website preview

This feature is intended for a separate Vercel project, not the live Club T3 GYM deployment.

## 1. Deploy a separate preview project

1. In Vercel, create a new project from this repository.
2. Use the branch `feature/confidential-single-use-preview` for the first deployment.
3. Do not attach the production gym domain.
4. Set these environment variables for the preview deployment:
   - `PREVIEW_MODE=1`
   - `PREVIEW_SESSION_SECRET` = a fresh random value of at least 32 characters
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
5. Do not copy Razorpay, Meta CAPI, cron, WhatsApp, or other production write credentials into this preview project.
6. Keep `PREVIEW_MODE` unset in the production project. The production website is unchanged when it is unset.

Generate a session secret locally with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

The preview deployment is read-only: non-GET/HEAD/OPTIONS requests are rejected except for the invitation redemption endpoint. This prevents checkout, forms, account changes and other POST-based mutations during the presentation.

## 2. Apply the database migration

After configuring the existing project's database connection locally, run:

```bash
npm run db:migrate
```

This applies `0010_confidential_preview_invites.sql`. The raw invitation token is never stored; only its SHA-256 hash is saved. The redemption function atomically marks one invitation as used, so two simultaneous attempts cannot both succeed.

## 3. Create a one-time invitation

Set `PREVIEW_PUBLIC_URL` to the separate preview deployment URL in local `.env.local`, then run:

```bash
node scripts/create-preview-link.mjs
```

The link expires after 72 hours by default. To change that:

```bash
node scripts/create-preview-link.mjs --expires-in-hours=24
```

Send the generated URL privately to the client. Link-preview crawlers and opening the invitation page do not consume it. It is consumed only when the recipient presses **VIEW WEBSITE**.

### Vercel deployment access protection

This Vercel project has SSO protection enabled for deployment URLs. After creating the invitation, create a Vercel share link for the exact invitation URL (not just the deployment root) using Vercel's **Share deployment** action or the connected Vercel integration. The share link is a second bearer URL and expires after about 23 hours when newly created. Keep the invitation expiry at 20 hours or less so the invitation does not outlive the Vercel share link. Append/preserve the `_vercel_share` query parameter on the `/preview/<token>` URL. Do not send the plain deployment URL; it requires Vercel sign-in.

## 4. Access behaviour and limitations

- One successful redemption creates one browser session lasting four hours.
- Refresh and in-site navigation work during that session.
- The invitation cannot create a second session after redemption.
- Closing the browser may retain the HTTP-only cookie depending on browser behaviour; the signed session still expires after four hours.
- This is access control, not DRM: it cannot prevent screenshots, screen recordings, photographs, or copying information visible on screen.
- The invitation URL is a bearer credential. Anyone who redeems it first gets the one allowed session, so send it only to the intended recipient.
- The preview project should remain separate from production. Do not enable preview mode on the live production project.
