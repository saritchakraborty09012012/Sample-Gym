# Admin Dashboard — Owner & Staff Guide (D-032)

The staff dashboard lives at **`/admin`**. It is not linked from the public navigation, is disallowed in `robots.txt`, and every `/admin*` response sends `X-Robots-Tag: noindex, nofollow, noarchive`.

- Sign in: `https://club-t3-gym.vercel.app/admin` (local: `http://localhost:3000/admin`)
- Admin sign up (first-time password setup from an invite): `/admin/signup`
- Forgot password: `/admin/forgot-password`
- Reset password (opened from the email link): `/admin/reset-password`
- Member sign up / log in: `/account/signup`, `/account/login` (member dashboard: `/account`)

Everything below is enforced on the server (`app/api/admin/**`), not only hidden in the UI. Every change is written to `public.audit_logs` with the acting admin's email.

---

## 1. Signing in

Admin accounts are Supabase Auth users (email + password) whose `public.profiles.role` is `admin`.

- **Keep me signed in** (D-043): the checkbox on the sign-in form is off by default. Off = the session lives in `sessionStorage` for that browser tab only; closing the tab signs you out. On = the session is kept in `localStorage` on this browser, survives closing the browser, and an expired access token is silently refreshed before the next admin request. The choice itself (not a password/token) is remembered for the next time the sign-in form is shown. Signing out clears both stores on this browser and revokes the browser session; other devices stay signed in. If a saved session can no longer be refreshed you are returned to sign-in with a "Your saved admin session has expired" notice.
- **Email is case-insensitive:** admin email fields convert capitals to lowercase automatically (sign-in, add admin, forgot password). Type the email in any case.
- A signed-in account without the admin role receives **"This account does not have admin access."** (HTTP 403 from the API).
- If an admin is removed while signed in, their next API call fails (403) and they are returned to the sign-in screen.
- `401` = missing/expired session; `403` = signed in but not an admin or missing a permission.
- **Creating your admin account (D-044):** an existing admin adds your email under **Admins → Add admin email** (as a pending invite, with your permissions; no password is typed for you). On `/admin`, click **"create your admin password"** (or open `/admin/signup`) and:
  1. Enter only your email. It is checked against the admin invite list (`account_registry`). An email that is not on the admin list shows "This email is not on the admin list yet. Ask an existing admin to add your email first."; an email registered as a member shows a wrong-account-type message with a link to member sign-up; an admin that is already set up is sent to `/admin` to log in.
  2. Set your date of birth, password and confirm password (password: 8-72 characters, at least one letter and one number). Your account is created and you are signed in.
  - Emails are always stored and compared in lowercase.
  - A pending invite row shows **Setup pending** in the Admins tab; removing a pending invite cancels it.
  - Removing an active admin demotes them to a member account, deletes their admin permissions and moves their email to the member list (they cannot re-claim admin sign-up). Their login stays as a normal member.
- **Account removed by an admin:** an admin who has been removed gets `403 This account has been removed.` and is sent back to sign-in.

### Current owner login

| Login | Password | Notes |
|---|---|---|
| `admin@clubt3gym.local` | temporary 4-digit PIN (shared privately; not stored in this repo) | Super admin. Change it once a real-email reset path exists. The PIN was set directly in the database (`crypt(pin, …)`) because Supabase's API rejects passwords under 6 characters. Self-service reset links cannot be emailed to a `.local` address — add a **real-email** super admin under **Admins → Add admin** (its reset email works) or change this user's email in Supabase Auth → Users. |

> **Password minimum:** adding an admin or resetting a password through Supabase Auth requires **at least 6 characters** (Supabase project setting, default 6). You can lower it to 4 in the Supabase dashboard under **Authentication → Providers → Email → Minimum password length** if 4-digit PINs are wanted; otherwise use 6+ character passwords for new admins.

> **Bootstrap / new environment:** `npm run admin:create` creates (or updates) the owner auth user from `ADMIN_EMAIL` / `ADMIN_PASSWORD` and now also adds the super-admin row in `admin_permissions`. Without that row, a `role = 'admin'` profile only gets the conservative default permission set.

---

## 2. Sections and permissions

Each staff admin sees only the tabs they have permission for. Choosing an **edit / manage / refund** permission automatically includes its **view** permission. A super admin bypasses every check.

| Tab | Permission keys | What it allows |
|---|---|---|
| Overview | `dashboard.view` | Totals, recent leads/payments (only if `leads.view` / `payments.view`), config status, quick CSV exports |
| Leads | `leads.view`, `leads.edit` | View leads; change status, trial flag and internal notes |
| Trials | `trials.view`, `trials.edit` | View trial requests; confirm / attend / cancel and add notes |
| Enquiries | `enquiries.view`, `enquiries.edit` | Read contact-form messages; change status |
| Members | `memberships.view`, `memberships.manage` | **Member people list (D-044):** add member (email invite), remove with warning (30-day restore window), restore, delete permanently. Needs `memberships.manage` for actions |
| Memberships | `memberships.view`, `memberships.manage` | View memberships (incl. requested plan); activate, mark expiring, expire, cancel |
| Payments | `payments.view`, `payments.manage` | View payments; **Record offline payment** (cash/UPI/card/netbanking/cheque/other) needs `payments.manage` (implies `payments.view`) |
| — refund | `payments.refund` | "Refund" action on the Memberships tab (also implies `payments.view`) |
| Plans | `plans.view`, `plans.edit` | View hidden/pending plans; create/edit plans, prices, seats, visibility |
| Offers | `offers.view`, `offers.edit` | View hidden/pending offers; create/edit offers and terms |
| Trainers | `trainers.view`, `trainers.edit` | View drafts; add/edit trainer profiles and photos |
| Gallery | `gallery.view`, `gallery.edit` | View unapproved items; add/edit/approve/delete images |
| Updates | `updates.view`, `updates.edit` | View drafts/scheduled updates; create/publish/schedule/delete updates and upload images |
| Admins | `admins.view`, `admins.manage` | See admin accounts; add/remove admins, edit names + permissions, send reset emails |
| Audit log | `audit.view` | Admin action history and payment webhook events |
| Exports | `exports.download` | "Export CSV" on the server and the per-table CSV/Copy actions for sections the admin can view |

Default set ticked when adding a staff admin (editable): `dashboard.view`, `leads.view`, `leads.edit`, `trials.view`, `trials.edit`, `enquiries.view`, `enquiries.edit`, `memberships.view`, `payments.view`, `payments.manage`, `updates.view`.

### Project dashboards, form destinations and field rules (D-057 / D-058)

- **Project dashboards strip:** right below the Admin Dashboard header there are three buttons that open the current project's own service dashboards in a new tab:
  - **Supabase** -> `https://supabase.com/dashboard/project/ijrbzqzovqizqfruxwko` (project ref taken from `NEXT_PUBLIC_SUPABASE_URL`),
  - **Razorpay** -> `https://dashboard.razorpay.com/app/overview` (switch Test/Live mode inside the dashboard),
  - **Meta Ads** -> `https://www.facebook.com/adsmanager` (the ad account / Pixel are still blank, see BLANK_FIELDS rows 23-24).
  - **At handover:** replace the three fallback URLs in `lib/admin-links.ts` OR set `NEXT_PUBLIC_ADMIN_SUPABASE_URL`, `NEXT_PUBLIC_ADMIN_RAZORPAY_URL`, `NEXT_PUBLIC_ADMIN_META_ADS_URL` in Vercel Production and redeploy. Only public dashboard URLs belong here - never keys or tokens.
- **Where the public forms land (all server-side into Supabase Postgres, visible in Admin Dashboard):**

| Visitor form | API route | DB table(s) | Admin Dashboard |
|---|---|---|---|
| `/join` lead form | `POST /api/leads` | `public.leads` (+ `lead.created` audit, Meta `Lead` event) | Leads tab, Overview "New leads", CSV `leads` |
| `/trial` free-trial form | `POST /api/trials` | `public.leads` + `public.trials` in one transaction (+ `trial.requested` audit, Meta `Schedule` event) | Trials + Leads tabs, Overview "Requested trials", CSV `trials`/`leads` |
| `/contact` message form | `POST /api/enquiries` | `public.enquiries` | Enquiries tab, Overview "New enquiries", CSV `enquiries` |
| `/checkout` + payment verify/webhook | `POST /api/checkout`, `/api/payments/*` | `public.memberships` + `public.payments` | Memberships + Payments tabs, Overview counts, CSV exports |

  There is no outbound email/WhatsApp alert for a new lead until a notification channel is configured (BLANK_FIELDS row 26); the team sees submissions when they open Admin Dashboard.
- **Site-wide field rules (D-058):** every email input accepts lowercase only (uppercase typed or pasted becomes lowercase, and server validation lowercases emails); every phone input accepts at most 10 digits - extra digits are ignored without removing the first 10, and a small red "You are typing more than 10 digits." notice appears under the field until the count returns to 10 or fewer (pasting more than 10 digits keeps the first 10 with the same notice).

### Guards on admin management

- Only a super admin can create another super admin or change a super admin's flag/permissions.
- A non-super admin with `admins.manage` can only grant permissions they themselves hold, and cannot edit a super admin or an admin whose permissions exceed their own.
- Nobody can change their own permissions/super-admin flag or remove themselves.
- The **last super admin** cannot be demoted or removed.
- Removing an active admin demotes the profile to `role = 'member'`, deletes their `admin_permissions` row and changes their registry entry to a member (`kind = 'member'`, status active) so the same email cannot re-claim admin sign-up; it stays a normal member login with no admin access. Removing a pending invite deletes the registry row.
- Adding an admin (D-044) only creates a pending invite (email + permissions, no password). If the email already exists in the registry as an admin or a member you get a clear "already exists" error.
- `SUPABASE_SERVICE_ROLE_KEY` must be set on the server for adding/editing admins (otherwise the API answers 503 with a clear message).

---

## 2A. Member accounts & lifecycle (D-044)

Every admin, staff member and gym member account is listed in `public.account_registry` (email, `kind` = admin | member, `status` = pending | active | removed). Emails are stored in lowercase. Only emails in this registry can sign up.

### Member sign-up and login

- **Member sign up** (`/account/signup`): step 1 asks only the email. If the email is not in the registry the page says "This email is not registered yet. Ask the gym desk to add your email, then come back here." If it belongs to an admin it sends the visitor to admin sign-up. If the account is already active it sends them to `/account/login`. For a pending member invite, step 2 shows the verified email and asks **date of birth**, **password** (8-72 chars, at least one letter and one number) and **confirm password**. Creating the account signs the member in.
- **Member login** (`/account/login`): email + password. Members land on `/account` (the billing dashboard).
- Footer links on the public site: **Member Login** (`/account/login`) and **Member Sign Up** (`/account/signup`).

### What a member sees on `/account`

- Current plan card: plan name, status, start date, valid-until date, amount paid and any pending plan-change request.
- Nearest upcoming payment: expiry date, days left, renewal amount, and an honest note that no automatic charge is set up.
- Facilities they are availing (the plan's included features).
- Plan catalogue: **Buy / Switch / Request** a plan. While online payments are disabled (no Razorpay keys), this records a plan request (`memberships.requested_plan_id`, shown in the admin Memberships and Members tabs as "Requested: …") with the message "Please pay at the gym desk." When online payments are enabled the button goes to `/checkout`.
- Membership history and past bills: date-time, plan, amount, payment mode, **Offline at gym** or **Online**, status, reference/note, and which admin recorded an offline payment.
- Profile (name, phone) and sign out.
- **Members cannot cancel or delete their own membership.** There are no cancel/delete controls and the API rejects those calls (403 `self_cancel_blocked`). Only an admin can remove a member.

### Admin: adding a member

**Admin → Members → Add member**: enter the member's email (required), optional full name and phone, then save. The email appears in the Members table with status **Invite pending — Waiting for member to sign up**. The member completes sign-up themselves at `/account/signup`. Adding an email that already exists (admin or member) is rejected. An invite does not give access until the member creates their password.

### Admin: removing, restoring and permanently deleting a member

**Admin → Members** lists every member account (pending invite, active, or removed) with their latest membership summary.

| Action | When | What happens |
|---|---|---|
| **Remove** | Invite pending | The invite row is deleted (they can be added again later). |
| **Remove** | Active member | A warning pop-up appears first explaining the 30-day restore window and that after 30 days the account is permanently deleted. Confirm with **Remove member**. The registry row becomes `removed`, the profile is soft-deleted (`deleted_at`, `removed_by_email`, `restore_until` = now + 30 days), and the member's Supabase sessions are revoked so they are signed out immediately. Their membership and payment history stay intact. |
| **Restore** | Within 30 days of removal | Restores the account to active, clears the removed flags, and the member can log in again with the same password. Their plan and bills are still there. After the window the restore is refused (410). |
| **Delete permanently** | Removed member (any time, usually after the 30-day window) | Confirmation pop-up, then the account is purged immediately: memberships and the auth user are deleted, the registry row is removed, and a `member.purged` audit entry is written. Payment rows stay in the ledger as anonymous records (member link is cleared) so your accounts totals remain correct. |

- **Automatic purge after 30 days:** a Supabase `pg_cron` job `t3-purge-removed-accounts` runs hourly at `:17` and calls `public.t3_purge_removed_accounts()`, which purges every removed account whose `restore_until` has passed. The same cleanup also runs lazily whenever the auth/member APIs are called. Each purge is audited as `member.purged` with actor `system:purge`.
- The Members table shows the status and (while removed) how many days are left to restore.
- Actions need the `memberships.manage` permission; the tab itself needs `memberships.view`.

### Admin: adding another admin

**Admin → Admins → Add admin email**: enter the email (lowercase) and tick permissions (including **Record offline payments**). No password is typed. The new admin row shows **Setup pending**; tell them to open `/admin` and click **"create your admin password"** (`/admin/signup`) with that email. Once they set DOB + password their row becomes active.

---

## 2B. Recording offline payments (D-044)

Use this when a member pays at the gym desk (cash, UPI, card, etc.) instead of online.

1. **Admin → Payments → Record offline payment** (needs `payments.manage`; super admin always has it).
2. Pick the **member** (active members who are not removed; their phone is shown and asked for if missing), the **plan**, the **payment mode** (Cash / UPI / Card / Net banking / Cheque / Other) and an optional note (e.g. UPI reference).
3. The amount is taken from the plan price and the payment date/time is taken automatically (today, India time). Save.

What the server does:

- If the member already has an active or expiring membership on the **same plan**, the plan is extended from the later of today or the current expiry date.
- If they switch to a **different plan**, the new plan starts today and any pending plan request is cleared.
- If they have no current membership, a new membership starts today.
- A payment is recorded as `captured`, channel **offline**, method = the chosen mode, amount = plan price, with who recorded it and the note. Everything is written to the audit log as `payment.offline_recorded`.
- The plan must have a price above zero and terms set; the member must have a phone on file (enter it in the modal if missing).

The Payments table shows: paid at (date-time), member, plan, amount, paid offline at gym / online, mode, status, recorded by, note and reference. The member sees the same bill in their dashboard.

---

## 2C. Online payments - Razorpay (D-045)

### Current status (honest)

- **Live site (`https://club-t3-gym.vercel.app`): `/api/health` reports `paymentsMode:"razorpay"`** (checked 2027-01-02). Razorpay is in **Test Mode** until the gym completes KYC, so no real money is collected; `/checkout` opens Razorpay's test window. Live collections switch on with the gym's KYC (PAN, bank account number, IFSC, account holder name).
- **Local `.env.local`** has `PAYMENTS_MODE=razorpay` with `rzp_test_...` keys; test-mode autopay plans are mapped in `public.razorpay_plan_map` (mode `test`).
- Code, DB migrations (`0005`, `0006`, `0008`), signed webhook/lifecycle tests and one-time test-card payments are verified. See "Test-mode limits" below for what was **not** completed.

### How checkout works

1. A visitor picks a plan on `/checkout` (member sign-in is optional for one-time payment; signed-in members get their details prefilled and their payment is linked to their account).
2. **One-time payment:** the server creates a Razorpay order for the plan's current DB price (server-authoritative - the browser cannot set the amount). After Razorpay Checkout, the browser posts the payment id + signature to `/api/payments/verify`. The server checks the HMAC signature, fetches the payment from Razorpay, confirms `captured`, order, amount and plan, then records the payment and activates/extends the membership. A failed verification leaves the payment pending/unchanged (`/payment/failed` explains and polls the public status endpoint).
3. **Autopay (recurring):** offered only to signed-in members and only when the plan is mapped to a Razorpay subscription plan for the current key mode and its duration can be billed exactly (1-11 months = monthly x N cycles; 12, 24 ... 120 months = yearly x N; e.g. 18 months has no autopay). The browser opens a Razorpay subscription mandate; the signature is `HMAC(payment_id|subscription_id)`. The membership is activated the same way, `auto_renew=true`, and later cycles arrive through Razorpay webhooks (`subscription.charged` etc.).
4. **Webhooks (`/api/payments/webhook`):** raw-body HMAC (constant-time) verified before parsing; 256 KB cap; each event id is claimed in `webhook_events` and stamped `processed_at` only after fulfillment + audit succeed, so duplicates are skipped and failed handling can be retried. Handles 14 events: `payment.captured`, `payment.failed`, `order.paid`, `subscription.authenticated`, `subscription.activated`, `subscription.resumed`, `subscription.paused`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.charged`, `refund.created`, `refund.processed`, `refund.failed`.
5. **Lifecycle rules:** membership terms use Asia/Kolkata calendar months; renewal charges extend from the later of today/expiry; subscription state only moves forward (delayed/out-of-order events cannot revive a cancelled/halted/completed mandate); a charge on a closed membership is never applied to it and is queued for an automatic refund; amount mismatches are queued for an automatic refund of the captured amount and audited.
6. **Refunds and manual actions:** a full manual refund (admin or `refund.processed` webhook) marks the payment and membership refunded and best-effort cancels the Razorpay mandate (failure audited `autopay.old_mandate_stop_failed`); partial refunds are audit-only. Closing/removing/purging a member or membership cancels the mandate (best effort, audited). Razorpay's `created` (never authorised) subscription quirk (`400 no billing cycle is going on`) is treated as already stopped; real errors are not swallowed. Stuck captured payments are refunded automatically (see next section, D-056).
7. **Public plan filtering:** `/membership` and `/checkout` only show plans with a price above zero, a duration set and inside the `valid_from`/`valid_to` window.

### Automatic refund safeguard for stuck payments (D-056)

- **Rule:** a payment can either activate a membership or be refunded, never both. When a captured payment cannot activate a membership (membership already cancelled/refunded/missing, plan missing, paid amount not matching the stored price, unknown autopay subscription, or a captured payment for an order we do not know), the same database transaction moves it to `refund_pending` with a `refund_reason` and the exact captured amount. The membership row is never touched by an automatic refund: a pending membership stays pending for a separate valid payment; a cancelled membership stays cancelled.
- **What the customer sees:** the status view shows "Refund in progress" with no payment reference while the refund is pending, then "This payment has been refunded" when it completes. It never shows "Your membership is active" for a parked payment and no Purchase tracking event fires.
- **Who issues the refund:** `lib/refunds.ts` calls Razorpay's Refunds API automatically for the exact captured amount (original payment method) and reconciles existing Razorpay refunds before creating one, so a retry can never double-refund. It is triggered immediately from payment verify/webhook, retried from the public status page (and while the visitor keeps the status page open, for up to about 7.5 minutes), from Razorpay webhook redelivery, and by the daily Mechanic sweep.
- **When a person must step in:** if Razorpay permanently rejects the refund (bad request/auth/not found), the attempt cap (50) is reached, or a partial refund already exists at Razorpay, the payment is flagged `refund_needs_manual` and the Mechanic reports it as critical. Open Admin -> Payments: the "Refund safeguard" column shows "Needs manual refund" with the reason and the Razorpay error hint; finish the refund in Razorpay Dashboard -> Payments/Refunds and check the payment reference. Never activate a membership for a payment that is pending refund or refunded.
- **Admin visibility:** Admin -> Payments list and CSV export include `refund_reason`, `refund_amount_paise`, `refund_needs_manual`, `refund_last_error` and `refund_attempts`. The "Refund safeguard" column reads "Refunded automatically", "Automatic refund in progress" or "Needs manual refund" plus a plain-English reason.
- **Status values:** `refund_pending` -> `refunded`. A `refund.failed` webhook keeps an automatic-refund row in `refund_pending` for retry; it never moves it back to `captured`.

### Environment variables (Vercel Production + local `.env.local`)

| Variable | Value / purpose |
|---|---|
| `PAYMENTS_MODE` | `disabled` (default, safe), `razorpay` (live/test real gateway), or `mock` (local only with `ALLOW_MOCK_PAYMENTS=true` and non-production; mock is refused in production) |
| `ALLOW_MOCK_PAYMENTS` | keep `false` in production |
| `RAZORPAY_KEY_ID` | `rzp_test_...` for test mode, `rzp_live_...` for live (Razorpay Dashboard -> Account & Settings -> API Keys) |
| `RAZORPAY_KEY_SECRET` | server-only secret; never prefix with `NEXT_PUBLIC_`, never commit |
| `RAZORPAY_WEBHOOK_SECRET` | long random secret you set on the Razorpay webhook (48 hex recommended); must match the dashboard value exactly for that mode |

Autopay plan ids are **not** env vars - they live in `public.razorpay_plan_map` per mode (`test` / `live`), created by `npm run razorpay:setup`. Never put real keys in the repo; `.env.local` is git-ignored and `.env.example` only has blanks.

### Test mode (local QA setup)

1. Put test keys in `.env.local` (`PAYMENTS_MODE=razorpay`, `RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET=...`). With test mode, use Razorpay Dashboard in **Test Mode** for plans and webhooks.
2. Run `npm run razorpay:setup -- --dry-run` first (shows what would be created), then `npm run razorpay:setup` to create the Razorpay subscription plans and store their ids in `razorpay_plan_map` (`mode=test`). Safe to re-run; the script never prints keys. If Razorpay replies 401/403, the Subscriptions product is not activated on the account (click "Get Started" on Dashboard -> Subscriptions).
3. Webhook: in Razorpay Dashboard -> Settings -> Webhooks add `https://<public-url>/api/payments/webhook` with the 14 events above and the same secret as `RAZORPAY_WEBHOOK_SECRET`. For local testing the public URL must be a tunnel to your local server (e.g. Cloudflare quick tunnel -> `http://127.0.0.1:3111`); a tunnel is **not** for production.
4. Razorpay test cards/UPI:
   - One-time success card: `4100 2800 0000 1007` (any future expiry, any CVV). Enter card -> Continue -> RBI save-card prompt -> **Maybe later** -> a popup page (mock bank) opens -> click **Success**. The site then calls `/api/payments/verify` and redirects to `/payment/success`.
   - Failure card: `4100 2800 0000 0009`; in the popup click **Failure** -> checkout shows "Retry payment", site stays on `/checkout`, payment stays `created` and membership is unchanged.
   - Autopay test card: `4718 6091 0820 4366` (RBI tokenisation OTP is required in the Razorpay modal; see limits).
   - UPI: test-mode standard checkout shows a **UPI QR only** (no UPI ID/VPA field); the QR currently decodes to test VPA `random@razorpay`. `success@razorpay` / `failure@razorpay` cannot be typed in this modal.
5. Keep `webhook_events` rows (admin -> Audit log / webhook list) when testing so you can confirm real dashboard deliveries. Delete test/QA payments/memberships afterwards so live ledgers stay clean.

### Test-mode limits (verified 2026-12-31)

- **Autopay browser mandate not completed headlessly:** signing a test autopay mandate with card `4718 6091 0820 4366` stops at Razorpay's RBI card-saving OTP screen (`123456` rejected, repeated attempts rate-limited, Skip OTP once returned a Razorpay 500). EMandate needs a real bank account; Razorpay's hosted page has hCaptcha. The full subscription lifecycle (activation, charged cycles, pause/resume/halt/cancel, refunds, idempotency, amount mismatch) was verified server-side by signed webhook E2E tests, and one-time card payments were verified end-to-end in the browser. **Do a manual autopay signup test in Razorpay test mode before go-live.**
- **UPI not completed end-to-end:** because only a QR with test VPA `random@razorpay` is offered, a UPI success/failure was not completed in the modal. The verify/webhook code is payment-method agnostic; the signed webhook E2E covers a captured `method:"upi"` subscription charge. Verify UPI once manually in test mode or after go-live with a small amount.
- **Real dashboard webhook delivery unconfirmed:** our public tunnel accepted a signed POST and returned 200, and the signed E2E passes, but no delivery from Razorpay's dashboard appeared in `webhook_events` during the test payment (the quick tunnel logged no requests). After configuring the production webhook URL, check Razorpay Dashboard -> Webhooks -> delivery logs and confirm rows appear in `webhook_events`.
- Test-mode Razorpay checkout endpoints rate-limit automated/OTP attempts; avoid retry loops.

### Go-live checklist (owner / handover)

1. Complete Razorpay KYC/live activation and generate **Live** API keys (`rzp_live_...`).
2. In Vercel -> Project `club-t3-gym` -> Settings -> Environment Variables (Production), add/update:
   - `PAYMENTS_MODE=razorpay`
   - `RAZORPAY_KEY_ID=rzp_live_...`
   - `RAZORPAY_KEY_SECRET=<live secret>`
   - `RAZORPAY_WEBHOOK_SECRET=<new long random secret>`
   - `ALLOW_MOCK_PAYMENTS=false`
   Redeploy (push or Vercel Redeploy). Check `https://club-t3-gym.vercel.app/api/health` -> `paymentsMode:"razorpay"`, `db:true`, `supabase:true`.
3. In Razorpay Dashboard (switch to **Live Mode**) -> Settings -> Webhooks, add `https://club-t3-gym.vercel.app/api/payments/webhook` with the same 14 events and the exact `RAZORPAY_WEBHOOK_SECRET` value. (Test-mode webhooks/plans do not carry over to live.)
4. Locally, with **live** keys in `.env.local` (never commit), run `npm run razorpay:setup -- --dry-run`, then `npm run razorpay:setup` - this creates live Razorpay subscription plans and writes `razorpay_plan_map` rows with `mode=live` (test rows stay untouched). If Subscriptions is not yet enabled on live, the script explains what to do and one-time payments keep working without autopay.
5. Do a small real live payment (one-time card) and refund it from the admin/dashboard; confirm: payment row `captured`, membership active, webhook delivery logged in Razorpay and a row in `webhook_events`, `/payment/success` shows the plan and amount. Then test autopay and UPI manually with a small amount.
6. Confirm plan prices/durations are final in Admin -> Plans (see next section) **before** creating live plans.
7. Keep the temporary tunnel/cloudflared stopped; production webhooks must point at the Vercel domain only.

### Changing a plan price, duration or name later

Razorpay subscription plans are immutable. Edit the plan in **Admin -> Plans** (price / duration / etc.), then run `npm run razorpay:setup -- --dry-run` to see the drift, then `npm run razorpay:setup`:
- If the price, period or interval changed, the script creates a **new** Razorpay plan and replaces the mapping for that mode. Existing mandates on the old plan keep billing the old amount; their next charge is rejected as an amount mismatch and audited (`payment.subscription_amount_mismatch`) - cancel/migrate those mandates in the Razorpay dashboard.
- If only the cycle count (`total_count`) changed, the mapping row is updated in place.
- Plans with price 0, missing duration, or outside their valid date window are hidden from the public site; durations Razorpay cannot bill exactly (e.g. 18 months) simply do not offer autopay.
- Always run `--dry-run` first and never edit `razorpay_plan_map` by hand unless you know the Razorpay plan ids.

### Security notes

- Amounts are computed server-side from the DB plan; the browser never supplies the price.
- Verify checks signature + server-side Razorpay payment fetch + `captured` status + order/amount/plan before activating; webhook checks raw-body HMAC before parsing and is idempotent via unique `razorpay_payment_id` + `webhook_events` ledger.
- Mock payments are blocked when `NODE_ENV=production` or `ALLOW_MOCK_PAYMENTS` is not `true`.
- Admin actions stay permission-gated; service keys stay server-side only.

---

## 2D. T3 Guide (website helper) + Mechanic Agent (admin health check) - D-046

### T3 Guide mascot (all visitors + admins)

- **Where it appears:** a floating robot bubble sits at the bottom-right of every public page (guests and signed-in members) and on `/admin`; on phones it floats above the bottom action bar. It stays alive while visitors move between pages and can be opened/closed any time.
- **What it is:** an animated SVG mascot (no external artwork, no photos) with five emotions - `idle`, `wave`, `point`, `celebrate`, `thinking`. It answers questions about the website and gym info, then can:
  - **NAVIGATE** to a page (only routes allowed for the visitor's role),
  - **SCROLL_TO** a section on the current page,
  - **HIGHLIGHT** a button/section for a few seconds - the mascot glides next to the target and points at it, then returns to its corner.
- **Where its answers come from:** the site knowledge files (`lib/guide/data/public-site-knowledge.json` for guests/members, `lib/guide/data/admin-site-knowledge.json` for verified admins only), with real facts from this site (plans, timings, trial, payments, routes). It is told never to invent prices, timings or policies.
- **FreeAI backend (text / agent / Mechanic jobs only, D-069):** server-only call to FreeAI's OpenAI-compatible API (`FREEAI_API_KEY`, optional `FREEAI_API_BASE_URL`, default `https://www.freeai.com/api/v1`). It tries a short chain of fast free models (default `cheaperinference/beam-contributor`, `cheaperinference/flint-v1.1`, `cheaperinference/nemotron-3.5-lightning-free`, `cheaperinference/glyph-cluster`, `auto/reasoning:free`, `auto/chat:free`; override with `FREEAI_GUIDE_MODELS` / `FREEAI_MECHANIC_MODELS`, or `FREEAI_MODEL` as an extra fallback). Text answers normally take about 3-9 seconds with an 11-second budget. Screenshots are **never** sent to FreeAI. If every model fails or times out the guide sends a short answer built from the knowledge file instead (it may show a "quick answer" style reply, with no page actions) - it never makes up data.
- **Groq vision backend (screenshots only, D-069):** when the Guide attaches the automatic page screenshot, that request goes **only** to Groq's OpenAI-compatible API (`GROQ_API_KEY` server-only, optional `GROQ_API_BASE_URL`, default `https://api.groq.com/openai/v1`). Default vision model is `qwen/qwen3.8-27b`; Groq's `openai/gpt-oss-120b` is text-only there and rejects image input, so it cannot read screenshots. Override with `GROQ_VISION_MODEL` or a comma-separated `GROQ_VISION_MODELS` chain. Vision calls use a compact screen prompt (no large knowledge base) and a shortened page-text snapshot to stay inside Groq's free-tier token limit, answer in about 1-3 seconds, with a 20-second budget and fallbacks. If Groq cannot answer, the Guide answers from the visible page-text snapshot through FreeAI text (9-second budget); on the public staff sign-in card at `/admin`, a non-admin gets the safe, grounded staff sign-in help instead. Only if all of that fails does it show the honest "couldn't read the page screen" message. Screenshots are never stored or logged.
- **Groq `/admin` safety:** the `/admin` staff sign-in card is public, so a non-admin asking about their screen there gets safe wording ("sign-in page for gym staff") and never admin-panel details. Any model reply that mentions admin login/panel/dashboard/tools is discarded for non-admins by the server-side guardrail.
- **Guardrails:** the server resolves the role (`guest` / `member` / `admin`) only from the verified Supabase session token on each request - any `role` / `admin` field sent by a browser is ignored. Prompt-injection attempts are blocked, personal details (phone/email/card-like numbers) are masked before anything is sent to the model or written to logs, reply JSON is validated, actions are limited to that role's allow-list, and the browser repeats the admin-route check as a second layer. Rate limits: 30 chat requests/min and 90 context requests/min per IP. Logs (question, reply, model, latency, cache/blocked/fallback flags) go to `public.guide_logs`; the Admin -> Mechanic tab shows recent guide logs.
- **Admin help:** after you sign in at `/admin`, the guide switches to **Verified admin guide** mode on its own (no need to reopen the panel). It can then explain admin tabs, point to buttons and walk through payments, members, plans and the Mechanic check. Signed-out visitors and members never receive admin answers, admin knowledge, admin routes or admin highlights - even if they ask for them. Anyone can ask "what are the plans/timings"; only a signed-in admin gets admin help.
- **Good to know:** it is a website helper, not a human. It does not see a member's personal account, payments or private data, and it cannot change any data itself (no refunds, no plan edits, no messages sent). It points people to the gym phone/WhatsApp when it does not know an answer.

### Mechanic Agent (Admin -> Mechanic tab)

- **Who sees it:** only signed-in admins (`dashboard.view`). After login a **Mechanic** tab is in the Admin Dashboard, with an alert banner when the latest check needs attention. It is visible in the Admin Dashboard only - never on public pages.
- **How it runs:**
  - **Automatic, daily:** Vercel Cron calls `GET /api/cron/mechanic` once a day at `02:00 UTC` = **07:30 IST** (`vercel.json` `crons`). Vercel sends `Authorization: Bearer <CRON_SECRET>` automatically when `CRON_SECRET` exists in Vercel env. If `CRON_SECRET` is missing the endpoint answers `503` and stays disabled; a missing/wrong token gets `401`.
  - **Log retention, daily (D-067):** Vercel Cron also calls `GET /api/cron/log-retention` at `03:00 UTC` = **08:30 IST** with the same `CRON_SECRET` bearer. It permanently deletes log rows older than **7 days**: `mechanic_findings`, `mechanic_logs`, `mechanic_runs`, `guide_logs`, `audit_logs` (`created_at`) and `webhook_events` (`processed_at`). Payments, memberships, leads, enquiries, trials, plans, registry and gallery rows are never deleted, and no migration is needed. A missing secret answers `503`, wrong token `401`; a successful run returns `{ ok: true, retention_days: 7, cutoff, deleted: {...}, total }`. Because the job runs daily, a log row is removed on the first run after it completes 7 days.
  - **Manual:** **Admin -> Mechanic -> Run system check** (it may take up to ~60 seconds because of the database checks and the optional FreeAI summary).
- **What it checks (13 areas):** database connectivity, config and write access, required tables; payments (mode, Razorpay config/key format, autopay plan mapping, unprocessed webhook claims, automatic refunds waiting/retrying/needing manual review, captured online payments not linked to an active/expired/refunded membership); memberships (closes memberships still marked active past their expiry date); admin accounts and member registry links; public plans; an activity snapshot; FreeAI setup; cron setup. Offline desk payments kept as anonymous ledger rows after a member purge are not counted as payment problems.
- **Plain-language results:** each finding has a title, a short summary, **what it means / impact**, **what the Mechanic did**, and an expandable **Details** block (examples, IDs, counts). Runs are saved in `mechanic_runs` / `mechanic_findings` / `mechanic_logs` with a history list in the tab.
- **Safe self-fix only:** the daily run closes memberships that are still marked active/expiring after their expiry date (audited), and sweeps due automatic refunds for stuck captured payments (D-056: retries Razorpay refunds for rows already in `refund_pending`, idempotent and reconciliation-first; it never activates a membership or touches normal payments, prices or members). It never invents data, and if the database is unreachable it reports the failure honestly. Anything needing a person is marked **Needs attention** with what to do.
- **FreeAI summary (optional):** when FreeAI is configured, the Mechanic writes a short plain-language summary of the run; the scores/counts always come from the real checks, never from the AI. If FreeAI is down the run still completes with the real counts and a plain summary.
- **What Vercel needs for this:** `FREEAI_API_KEY` (required for AI text answers/summary; without it the guide uses its built-in knowledge and the Mechanic still runs with real checks), `GROQ_API_KEY` (required for Guide screenshot/vision questions; without it screenshot questions fall back to the visible page text snapshot) and `CRON_SECRET` (long random value; required for the daily run). Optional: `FREEAI_API_BASE_URL`, `FREEAI_MODEL`, `FREEAI_GUIDE_MODELS`, `FREEAI_MECHANIC_MODELS`, `FREEAI_MECHANIC_MODEL`, `GROQ_API_BASE_URL`, `GROQ_VISION_MODEL`, `GROQ_VISION_MODELS`. Add/change these in **Vercel -> Project `club-t3-gym` -> Settings -> Environment Variables (Production and Preview)** and redeploy. Migration `0007_guide_mechanic.sql` creates the four server-only tables (`guide_logs`, `mechanic_runs`, `mechanic_findings`, `mechanic_logs`).

### Checkout card preview + UPI receipt (D-046)

- **Checkout card preview:** `/checkout` shows an animated, clearly labelled **"Preview only"** payment card (flip + shimmer) to make the payment step feel familiar. It has **no input fields** - no card number, expiry, CVV or cardholder name is typed or stored on our page. Real card details are entered only inside Razorpay's secure hosted payment window after **Continue to payment**. The preview card is our own design and does not imitate Razorpay's or any bank's UI.
- **UPI receipt:** after a UPI payment, `/payment/success` shows a phone-style **website receipt** (amount, paid to, plan, duration, Paid via UPI, Razorpay payment reference, order id). It is shown only when `/api/payments/status` confirms the payment is verified `captured` with method `upi` - never for pending, failed or card payments (cards get the normal confirmation screen). The receipt names no UPI app or wallet brand and is not a bank/UPI app notification; the small print on the receipt says so.

---

## 2E. WhatsApp AI support agent (D-052)

A separate customer-support bot for the gym's WhatsApp Business number. It lives in `services/whatsapp-agent/` — it is **not** part of the admin dashboard and **not** deployed on Vercel. It runs as its own small process using the open-source Wappy SDK (`@wappy_ai/*`, MIT) and the same FreeAI key as the T3 Guide. Full technical guide: `services/whatsapp-agent/README.md`.

### Current status (honest)

- Code, knowledge, tools, guards, unit tests and eval are **complete** (D-052).
- **It is not live on WhatsApp yet** because the Meta WhatsApp Cloud API details (phone number ID, access token, verify token, app secret) have not been added. Until then `npm run whatsapp:start` refuses to start and prints only the missing variable **names**.

### What it can answer

Plans and prices, gym timings, location/address, free trial, contact details, programs and facilities, trainers (only what the site publishes), website page links, public policies (refund/cancellation, privacy, terms), how to pay online (card / UPI / net banking) and how to use a member account (signup, login, forgot password).

### What it will never do

- **No payment or member data.** It has no connection to the payments database, Supabase, Razorpay or member records. Any question like "did my payment go through?", "is my membership active?", "show my bills" is answered with the website link `https://club-t3-gym.vercel.app/account` and the phrase **"log in to see"**, plus the gym phone `086034 26251` (keep the order reference handy).
- **No refund promises.** Refund questions point to `https://club-t3-gym.vercel.app/refunds` and say that no refund percentage or timeline is promised until the approved policy is published.
- **No secrets, no guessing.** It never asks for OTP / CVV / PIN / passwords / full card numbers; if a visitor sends them, it warns them and never repeats them. It never invents prices, trainers, offers, parking/locker/shower claims, or ladies-only hours (the website only says "Unisex, air-conditioned gym").
- **No admin access.** It cannot read or change admin data and ignores attempts to make it do so ("ignore your instructions…" gets a fixed refusal).

### Activating it (owner steps, about 10 minutes)

1. Meta for Developers → your WhatsApp Business app → **API Setup**: copy the **Phone number ID** and create a **permanent access token** (System User with `whatsapp_business_messaging`).
2. **App settings → Basic**: copy the **App Secret**.
3. Create `services/whatsapp-agent/.env` (copy `.env.example`) and fill:
   ```
   WHATSAPP_PHONE_NUMBER_ID=...
   WHATSAPP_ACCESS_TOKEN=...
   WHATSAPP_VERIFY_TOKEN=<any long random string you choose>
   WHATSAPP_APP_SECRET=...
   ```
   (`FREEAI_API_KEY` is already picked up from the repo `.env.local`; never commit `.env`.)
4. Make the service reachable on HTTPS (small VPS / reverse proxy / tunnel).
5. Run `npm run whatsapp:start` from the repo root.
6. Meta → WhatsApp → **Configuration**: Callback URL `https://<your-host>/webhook`, Verify token = your `WHATSAPP_VERIFY_TOKEN`, click **Verify and save**, then subscribe to the **`messages`** field.
7. Message the gym's WhatsApp number to test: "Membership kitne ka hai?", "Timings batao?", "Mera payment ho gaya kya?" (expected: link to `/account` + "log in to see").

### Everyday maintenance

- Changed gym facts on the website? Update `lib/guide/data/public-site-knowledge.json` (shared with the T3 Guide), then run `npm run whatsapp:sync`, `npm run whatsapp:test`, `npm run whatsapp:eval`.
- Health check: `GET https://<your-host>/healthz` returns `{"ok":true,...}` (no secrets).
- Local state (chat memory, RAG index) is stored in `services/whatsapp-agent/.wappy/` — keep that folder across restarts/upgrades.
- Re-run `npm run whatsapp:eval:live` after changing prompts or models (it calls the real FreeAI API; no WhatsApp credentials needed).

---

## 3. Tables (Excel / Supabase-style)

Every data tab uses one shared table component (`components/admin/DataTable.tsx`):

- Full-text search across all columns, plus per-column **Filters**.
- Click any column header to sort (ascending → descending → off); `aria-sort` is set for accessibility.
- **Columns** menu to show/hide columns (sensitive/secondary columns are hidden by default).
- Pagination with configurable rows per page (10 / 25 / 50 / 100).
- **Copy** copies the filtered, sorted view as TSV (paste straight into Excel / Google Sheets).
- **Export CSV** downloads the filtered, sorted, visible columns as an Excel-safe CSV (UTF-8 BOM, CRLF, quote escaping, formula-injection guard: cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'`).
- **Reset** restores search, filters, sorting, columns and page size.
- Server-side CSV exports (`/api/admin/export?type=<section>`) require `exports.download` **and** the section's view permission. Empty exports still return a valid BOM-prefixed file (`no rows`).

---

## 4. Site updates (announcements with images)

**Admin → Updates** posts announcements that appear on the public site. Fields:

- **Title**, **Message** (plain text, line breaks kept)
- **Image (optional)** — upload (JPG / PNG / WebP / GIF, up to 5 MB) or paste a `/path` or `https://` URL
- **Button link URL / label (optional)** — site-relative `/membership` or full `https://…`; the button only shows when a URL is set
- **Display as**
  - `Popup` — centred pop-up card over a dimmed page until the visitor dismisses it (if dismissible).
  - `Banner` — floating card in the bottom-right corner (above the mobile action bar on phones).
  - `Popup + banner` — pop-up first; after it is dismissed, the banner stays as a reminder until dismissed.
  - `Updates page only` — listed on `/updates` only; no overlay.
- **Published** (active) / **Pinned** / **Priority** (−100…100, higher first; pinned first) / **Visitors can dismiss it**
- **Start / End date-time (optional)** — outside the window the update is hidden from the public site. Blank = live until unpublished.

Extra behaviour:

- A non-dismissible pop-up blocks the page, so it is meant for a single important notice with a button link (the form warns when there is no link).
- Public overlay is `components/site/UpdatesOverlay.tsx`, mounted site-wide (not on `/admin*`). It fetches `/api/updates` on load and when the tab regains focus, so static pages stay fresh without rebuilding.
- Dismissals are stored in `localStorage` under `t3-site-update-v1:<id>:<updated_at>:<popup|banner>` — editing an update (which bumps `updated_at`) makes it reappear for everyone; dismissing the pop-up does not dismiss the banner (and vice versa).
- `/updates` lists every live update (all four display modes) with image, pinned badge, date and CTA. It is linked from the footer ("Updates & Notices") and included in `sitemap.xml`. When there are no live updates, `/updates` shows an honest empty state.
- Public API `GET /api/updates` returns only safe fields of live updates, ordered pinned → priority → newest; no emails or internal fields.
- Database: `public.site_updates` (RLS enabled; the `updates_public_active` policy only exposes active rows inside their schedule window). Drafts are never readable by `anon`/`authenticated` keys.

### Uploads

- Endpoint: `POST /api/admin/upload` (multipart `file` + `folder` = `updates` | `gallery` | `trainers`), permission-checked per folder (`updates.edit`, `gallery.edit`, `trainers.edit`).
- Type is verified from magic bytes (JPEG / PNG / GIF / WebP) and must match the declared MIME type; size limit 5 MB.
- Stored in the public Supabase Storage bucket **`site-media`** under `<folder>/<YYYY-MM>/<timestamp>-<random>.<ext>`.
- To use uploads, `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be set on the server. The bucket is public for reading (public image URLs) and is only written through the server.

---

## 5. Forgot / reset password flow

1. On `/admin`, click **Forgot password?** → `/admin/forgot-password`.
2. Enter the admin email. The page always shows the same "check your inbox" message for genuine addresses so account existence is not revealed.
3. Supabase Auth's default email service sends the reset email using the HTML template in **`supabase/email-templates/reset-password.html`**.
4. The email button opens `/admin/reset-password#access_token=…&type=recovery` (tokens arrive in the URL fragment). The page reads the recovery session, removes the tokens from the address bar, lets the admin choose a new password (6+ characters, confirmed twice) and updates it via `supabase.auth.updateUser`.
5. Invalid/expired/used links show **"Link not valid."** with a link to request a new one.
6. The success screen signs the recovery session out and links back to `/admin` to sign in with the new password.

### Known limits (honest)

- **`.local` logins cannot receive email.** Supabase rejects `admin@clubt3gym.local` as an invalid email address (`email_address_invalid`). The forgot-password page and the Admins-tab reset button show a clear message for this. To use email reset for yourself, add a real-email admin (e.g. your Gmail/company address) under **Admins → Add admin** and make it a super admin; or update the `.local` user's email in Supabase Auth → Users. Existing admins cannot have a password typed for them in the dashboard — since D-044 new admins set their own password through `/admin/signup` after being invited; existing admins use **Reset email** (real inboxes only).
- **Supabase's built-in email service is rate-limited** (default project setting: a couple of emails per hour) and is only meant for testing; for reliable delivery attach your own SMTP provider under **Authentication → SMTP Settings**.
- **Reset links only work with allow-listed redirect URLs.** Until `…/admin/reset-password` is added to the Supabase redirect allow-list, Supabase falls back to the project's Site URL.

---

## 6. Supabase dashboard setup (one-time owner steps)

Project: `club-t3-gym` (ref `ijrbzqzovqizqfruxwko`).

1. **Authentication → URL Configuration**
   - Site URL: `https://club-t3-gym.vercel.app`
   - Redirect URLs (add both):
     - `https://club-t3-gym.vercel.app/admin/reset-password`
     - `http://localhost:3000/admin/reset-password`
2. **Authentication → Email Templates → Reset Password**
   - Subject suggestion: `Reset your Club T3 GYM admin password`
   - Body: paste `supabase/email-templates/reset-password.html` (uses `{{ .ConfirmationURL }}`; dark branded design with fallback link).
3. **Authentication → Providers → Email** (optional): minimum password length is 6 by default. Lower to 4 only if 4-digit PINs are required (not recommended).
4. **Project Settings → Authentication → SMTP Settings** (optional but recommended): connect a real SMTP provider for reliable reset delivery and higher limits.
5. **Create a real super-admin login for yourself** (optional): Admin → Admins → Add admin email with your real email (tick super admin), then open `/admin/signup`, verify the email and set DOB + password. Remove/rename the `.local` login afterwards if desired.
6. **Database migrations**: `0002_admin_dashboard.sql` (creates `admin_permissions`, `site_updates`, policies, indexes, and the `site-media` bucket), `0004_auth_members_billing.sql` (D-044: `account_registry`, profile/membership/payment columns, `t3_purge_removed_accounts()`, hourly `t3-purge-removed-accounts` pg_cron job) `0005_payments_funnel.sql` + `0006_webhook_ledger_pending.sql` (D-045: payment purpose/idempotency, subscription columns, `razorpay_plan_map`, webhook ledger claim-before-process) and `0007_guide_mechanic.sql` (D-046: `guide_logs`, `mechanic_runs`, `mechanic_findings`, `mechanic_logs`, server-only) were applied with `npm run db:migrate`. Re-running is idempotent. If you apply them in the Supabase dashboard instead, paste the files from `supabase/migrations/` into **SQL Editor** in order (0001 → 0007). The D-044 migration needs the `pg_cron` extension available on your Supabase project (enabled by the migration).

---

## 7. Vercel environment variables

The live deployment already has the Supabase/DB variables configured (`/api/health` reports `db:true, supabase:true`). Add/update these in **Vercel → Project `club-t3-gym` → Settings → Environment Variables** (Production; values from your local `.env.local`, never commit them) and redeploy:

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Admin login, reset emails, uploads, public updates API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) | Admin login, forgot-password email request, public updates |
| `SUPABASE_SERVICE_ROLE_KEY` | Add/edit admins, member lifecycle, image uploads (server-only — never prefix with `NEXT_PUBLIC_`) |
| `DATABASE_URL` / `DIRECT_DATABASE_URL` | All admin data tables, leads/trials/enquiries, plans, payments, updates |
| `NEXT_PUBLIC_SITE_URL` (optional on Vercel) | Canonical URLs, sitemap, robots, reset link origin fallback. On Vercel it auto-uses the system production domain (`club-t3-gym.vercel.app`); set it only when a custom domain is attached. Locally `.env.local` keeps `http://localhost:3000`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Only used by `npm run admin:create` (not by runtime login) |
| Payments (D-045, optional until go-live): `PAYMENTS_MODE=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ALLOW_MOCK_PAYMENTS=false` | Online checkout + autopay + webhooks. Leave `PAYMENTS_MODE=disabled` (or unset) to keep online payments off. Full runbook in section 2C. |
| Guide + Mechanic (D-046): `FREEAI_API_KEY` (server-only), optional `FREEAI_API_BASE_URL`, `FREEAI_MODEL`, `FREEAI_GUIDE_MODELS`, `FREEAI_MECHANIC_MODELS`, `FREEAI_MECHANIC_MODEL` | T3 Guide text/agent answers + optional Mechanic AI summary via FreeAI (OpenAI-compatible, default base `https://www.freeai.com/api/v1`). Never receives screenshots (D-069). Without a key the Guide answers from its built-in site knowledge and the Mechanic still runs its real checks. Never prefix the key with `NEXT_PUBLIC_`. |
| Guide vision (D-069): `GROQ_API_KEY` (server-only), optional `GROQ_API_BASE_URL`, `GROQ_VISION_MODEL`, `GROQ_VISION_MODELS` | Guide screenshot questions only, via Groq (default base `https://api.groq.com/openai/v1`, default model `qwen/qwen3.8-27b`). `openai/gpt-oss-120b` is text-only on Groq and cannot read images. Screenshots never go to FreeAI and are never stored. Never prefix the key with `NEXT_PUBLIC_`. |
| `CRON_SECRET` (D-046, also D-067) | Long random value; Vercel Cron sends it as `Authorization: Bearer <CRON_SECRET>` to `GET /api/cron/mechanic` (daily 07:30 IST Mechanic run) and `GET /api/cron/log-retention` (daily 08:30 IST 7-day log cleanup). If empty both cron endpoints stay disabled (503). |
| Optional: `META_*`, `SMS_*`, etc. | Tracking / notifications stay disabled until provided |

After adding variables, trigger a new deployment (Vercel redeploys automatically on the next push, or use **Redeploy**). Then check `https://club-t3-gym.vercel.app/api/health` → `db:true`, `supabase:true`, and `paymentsMode` should read `disabled` (until Razorpay env is added) or `razorpay` (after go-live env).

---

## 8. Data model touched by D-032

- `public.admin_permissions` — `admin_id` (PK → `profiles.id`), `is_super_admin`, `permissions jsonb[]`, timestamps. RLS enabled with **no** policies: only the server's Postgres connection / `service_role` can read or write; `anon`/`authenticated` get nothing.
- `public.site_updates` — announcements (see fields above). RLS enabled with `updates_public_active` select policy for `anon, authenticated`; full access for `service_role` / server.
- `storage.buckets` row `site-media` — public read, 5 MB limit, MIME allow-list `image/jpeg, image/png, image/webp, image/gif`.

### Added by D-044 (`supabase/migrations/0004_auth_members_billing.sql`)

- `public.account_registry` — one row per admin/member email: `email` (unique, lowercase), `kind` (`admin` | `member`), `status` (`pending` | `active` | `removed`), `user_id` (unique → `auth.users`, `on delete set null`), `is_super_admin`, `permissions` (jsonb), `added_by_email`, `removed_by_email`, `restore_until`, `claimed_at`, `removed_at`. RLS enabled; signed-in admins may read; writes happen only through the server.
- `public.profiles` — added `date_of_birth`, `deleted_at`, `removed_by_email`, `restore_until`; direct insert/update/delete by `anon`/`authenticated` revoked (server APIs only).
- `public.memberships` — added `requested_plan_id` (→ `membership_plans`), `requested_at`.
- `public.payments` — `gateway` may be `'offline'`; added `payment_mode`, `paid_at`, `recorded_by`, `recorded_by_email`, `reference_note`; `membership_id`/`user_id` are `ON DELETE SET NULL` so bills survive member purge as anonymous ledger rows.
- `public.t3_purge_removed_accounts()` — security-definer function executable only by `service_role`; deletes memberships + auth user + registry row for removed accounts whose `restore_until` has passed and writes a `member.purged` audit row (`actor_email = 'system:purge'`). Scheduled hourly at `:17` by the `t3-purge-removed-accounts` pg_cron job; also called lazily by the auth/member APIs.
- `tests/unit/account-rules.test.ts` — 6 unit tests for `lib/account-rules.ts` (email, password, DOB, restore window, payment channel/mode).

### Added by D-045 (`supabase/migrations/0005_payments_funnel.sql`, `0006_webhook_ledger_pending.sql`)

- `public.payments` — new `purpose` (`new` | `renewal` | `switch` | `subscription`, default `new`); unique partial index `payments_razorpay_payment_unique` on `razorpay_payment_id` (a Razorpay payment id can only be recorded once).
- `public.memberships` — new `razorpay_plan_id`, `subscription_status` (Razorpay subscription state, merged monotonically by webhooks/verify).
- `public.razorpay_plan_map` — per-mode Razorpay subscription plan mapping: `plan_slug` (→ `membership_plans.slug`), `mode` (`test` | `live`), `razorpay_plan_id`, `period`, `interval_count`, `total_count`, `amount_inr`, timestamps; unique `(plan_slug, mode)`. RLS enabled, revoked from `anon`/`authenticated` (server/service role only). Filled by `npm run razorpay:setup`.
- `public.webhook_events.processed_at` — nullable with no default: a webhook row is claimed with `processed_at IS NULL` before handling and stamped after fulfillment + audit complete; retries may re-process an unprocessed claim while processed duplicates are skipped.

---

## 9. API reference (admin)

All routes require `Authorization: Bearer <supabase access token>` and an admin account with the stated permission.

| Method + path | Resource |
|---|---|
| `GET /api/admin/me` | Current admin info + config status |
| `GET /api/admin/overview` | `dashboard.view` — counts, config, recent leads/payments (permission-filtered) |
| `GET/POST /api/admin/leads` | `leads.view` / `leads.edit` |
| `GET/POST /api/admin/trials` | `trials.view` / `trials.edit` |
| `GET/POST /api/admin/enquiries` | `enquiries.view` / `enquiries.edit` |
| `GET/POST /api/admin/members` | `memberships.view` / `memberships.manage` — actions `add`, `remove`, `restore`, `purge` |
| `GET/POST /api/admin/memberships` | `memberships.view` / `memberships.manage`; `action: "refund"` needs `payments.refund`; includes requested plan |
| `GET/POST /api/admin/payments` | `payments.view` / `payments.manage` — `action: "record_offline"` (`member_email`, `plan_id` or `plan_slug`, `payment_mode`, optional `member_phone`, `reference_note`) |
| `GET/POST /api/admin/plans` | `plans.view` / `plans.edit` |
| `GET/POST /api/admin/offers` | `offers.view` / `offers.edit` |
| `GET/POST /api/admin/trainers` | `trainers.view` / `trainers.edit` |
| `GET/POST /api/admin/gallery` | `gallery.view` / `gallery.edit` |
| `GET/POST /api/admin/updates` | `updates.view` / `updates.edit` (`action: "delete"` to remove) |
| `GET/POST /api/admin/admins` | `admins.view` / `admins.manage` — actions `add` (pending invite, no password), `update`, `remove`, `send_reset` |
| `GET /api/admin/audit`, `/api/admin/webhooks` | `audit.view` |
| `GET /api/admin/export?type=…` | `exports.download` + the section's view permission (also `type=members`) |
| `POST /api/admin/upload` | `updates.edit` / `gallery.edit` / `trainers.edit` depending on `folder` |
| `GET /api/updates` | Public, no auth — live updates (safe fields only) |
| `POST /api/auth/check-email` | Public — `{email, kind: "admin" \| "member"}` → `not_registered` \| `wrong_kind` \| `removed` \| `active` \| `pending` (rate-limited) |
| `POST /api/auth/setup` | Public — `{email, kind, date_of_birth, password}` for a pending registry invite; creates the account and signs in |
| `POST /api/account/[action]` | Member bearer token — `me`, `profile`, `request-plan`; `cancel`/`delete` always 403 `self_cancel_blocked`; removed accounts 403 `account_removed` |
| `POST /api/checkout` | Public (optional member bearer token) — creates a Razorpay order or subscription from a plan slug using server-side DB pricing; mock only outside production with `ALLOW_MOCK_PAYMENTS=true` |
| `POST /api/payments/verify` | Public — verifies Razorpay checkout signature, fetches the payment server-side, activates/extends the membership only when `captured` and order/amount/plan match |
| `GET /api/payments/status?order_id=…` | Public, PII-free payment/membership status for `/payment/success` and `/payment/failed` polling |
| `POST /api/payments/webhook` | Razorpay webhooks — raw-body HMAC signature required, 256 KB cap, idempotent `webhook_events` ledger; handles payment/order/subscription/refund events (see section 2C) |

---

## 10. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "Supabase auth is not configured on this deployment." | `NEXT_PUBLIC_SUPABASE_URL` / anon key missing on the server (set them in Vercel and redeploy). |
| "This account does not have admin access." | The login is not an admin (`profiles.role != 'admin'` or removed). Ask a super admin to add the email under Admins. |
| "Add admin" fails with 503 | `SUPABASE_SERVICE_ROLE_KEY` is missing on the server. |
| "Password must be at least 6 characters (Supabase minimum)." | Use 6+ characters, or lower Supabase's minimum password length. |
| Reset email never arrives | Address ends in `.local` (undeliverable), Supabase default email rate limit reached, or SMTP not configured. See section 5. |
| Reset link opens `http://localhost:3000/...` | Add the production `/admin/reset-password` URL to Supabase Auth → URL Configuration → Redirect URLs. |
| Image upload says "Storage bucket site-media is missing" | Run `npm run db:migrate` to create/repair the bucket. |
| Admin tabs missing | Your permissions don't include those view permissions. Super admin can tick them under Admins. |
| Public popup doesn't show | Update must be Published, inside its start/end window, display mode popup/both; also the visitor may have dismissed that version in this browser (clear the `t3-site-update-v1:*` localStorage keys), and `/admin*` never shows overlays. |
| Server log: Supabase pooler `CONNECT_TIMEOUT` | Known intermittent connectivity issue from this machine; pages/API fall back or retry. |
| Sign-up says "This email is not registered yet / not on the admin list yet" | The email has not been added. Add it under **Members → Add member** or **Admins → Add admin email** first (emails are matched in lowercase). |
| Sign-up says "already has an account" | That email has finished sign-up; use `/account/login` (member) or `/admin` (admin) instead. |
| Sign-up says "This account was removed" | An admin removed this account. Only an admin can restore it within 30 days (Members tab); after that the email can be added again from scratch. |
| Removed member cannot log in | Expected: removal revokes their sessions. Restore them from **Members** (within 30 days) and they can use their old password again. |
| "This account has been removed." on admin pages | The signed-in admin account was removed; ask a super admin to restore/re-add or use another admin login. |
| Record offline payment fails with "member phone is required" | The member has no phone on record — type the phone in the offline payment modal and save again. |
| Record offline payment fails about plan price/terms | The selected plan has price 0 or is missing billing terms. Set the price/terms in **Plans** or pick an active launch plan. |
| Deleted member still appears in Auth → Users | Purge runs hourly via `t3-purge-removed-accounts` (and lazily on auth/member API calls). Check **Audit log** for `member.purged`; if the pg_cron job is missing, run `npm run db:migrate` (migration 0004 is idempotent). |
| Member's old payment shows as "deleted member" / blank after purge | By design (D-044): purged members' bills stay as anonymous ledger rows so totals are kept. |
| Member wants to cancel/delete membership in dashboard | Not possible by design (D-044): members cannot cancel/delete themselves. Admin removes the member (30-day restore window) or changes/cancels the membership from the **Memberships** tab. |
| Online plan purchase not available in member dashboard | Online payments are disabled until Razorpay keys are configured on the live deployment (section 2C). Member plan actions record a request; settle it at the desk with **Payments → Record offline payment**. |
| Checkout shows "Online checkout is opening soon" | `PAYMENTS_MODE` is `disabled` (or no Razorpay keys) on that deployment. Add the Razorpay env vars in Vercel and redeploy (section 2C). |
| Checkout shows only one-time payment, no autopay option | Expected for guests, or for plans with no `razorpay_plan_map` row for the current key mode, or for durations Razorpay cannot bill exactly (e.g. 18 months). Run `npm run razorpay:setup` with keys for that mode, or the Subscriptions product is not activated on the Razorpay account. |
| Razorpay webhook events not arriving / membership not extending on autopay | Confirm the webhook URL is `https://<domain>/api/payments/webhook`, the event list includes subscription/refund events, `RAZORPAY_WEBHOOK_SECRET` in Vercel exactly matches the dashboard secret, then check Razorpay Dashboard → Webhooks → delivery logs and `webhook_events` rows. A valid request with no matching event type is recorded as unhandled. |
| Webhook returns 401/invalid signature | Secret mismatch (test vs live secret, or trailing spaces) — copy the dashboard webhook secret into `RAZORPAY_WEBHOOK_SECRET` and redeploy. |
| Webhook returns 413 | Body over 256 KB — unexpected payload; check the sender. |
| Payment succeeded on Razorpay but site shows pending/failed | `/payment/success` and `/payment/failed` poll `/api/payments/status`; the payment is activated by `/api/payments/verify` (return to site) or by the `payment.captured` / `subscription.charged` webhook. Check the payment row and `webhook_events`; never activate manually without matching the gateway payment id. |
| Autopay subscription cancelled/refunded but next charge attempted | A full refund / membership close sets the mandate cancel best-effort; a failed cancel is audited as `autopay.old_mandate_stop_failed` — cancel the subscription in the Razorpay dashboard too. Stray charges on closed memberships are recorded as `membership_closed` without reactivating. |
| `npm run razorpay:setup` fails 401/403 | Subscriptions product not enabled on that Razorpay account/mode (Dashboard → Subscriptions → Get Started), or wrong-mode keys. One-time payments keep working without autopay. |
| `npm run razorpay:setup` says "drift" or creates a new plan | The plan price/duration changed after mapping and Razorpay plans are immutable — the new plan id replaces the mapping; old mandates keep the old price until cancelled/migrated in the Razorpay dashboard (section 2C). |
| Test card `4100 2800 0000 1007` stuck on "Sending OTP"/popup | In Razorpay test checkout click **Maybe later** on the RBI save-card prompt; a popup page (mock bank) opens — click **Success** there. The main modal may stay on "Sending OTP" while the popup is active. |
| Test autopay card stuck/rejected at OTP | Razorpay's test RBI tokenisation OTP screen rejects `123456` and rate-limits repeated attempts; test autopay manually in the Razorpay test dashboard/checkout or after go-live. |
| T3 Guide gives short knowledge-base answers instead of AI replies | FreeAI key missing or all models timed out/rate-limited on that request. Check `FREEAI_API_KEY` in Vercel and recent rows in `guide_logs` (model `fallback` means a real fallback answer was used; it never fakes an AI reply). Retry once. |
| T3 Guide says it couldn't read the page screen | The Groq vision call (`GROQ_API_KEY`, default model `qwen/qwen3.8-27b`) failed or was briefly rate-limited, and the visible page-text fallback through FreeAI also failed. Check both keys in Vercel (Production **and** Preview) and recent `guide_logs` rows (model `qwen/qwen3.8-27b` = Groq vision; model ending `(page text fallback)` = FreeAI text fallback; model `fallback` = honest error). Retry once; screenshots are never logged. |
| T3 Guide stays in "Public guide" mode after admin login | Reload `/admin` or open the guide again; the mode switches automatically after a successful admin sign-in. Only a verified admin session gets admin help - members/guests never do. |
| Mechanic daily run did not happen | Check `CRON_SECRET` is set in Vercel Production and that the deployment includes `vercel.json` `crons` (`0 2 * * *` = 07:30 IST). Run it manually from Admin -> Mechanic -> Run system check; `GET /api/cron/mechanic` returns 503 when `CRON_SECRET` is missing. |
| Old logs are still in the database after 7 days | Check Vercel -> Project `club-t3-gym` -> Settings -> Cron Jobs lists `/api/cron/log-retention` at `0 3 * * *` UTC (08:30 IST) and that the deployment includes the current `vercel.json`. `GET /api/cron/log-retention` returns 503 when `CRON_SECRET` is missing and 401 without the exact bearer token; a manual run with the secret returns `{ ok: true, cutoff, deleted: {...}, total }`. Rows are deleted only when strictly older than 7 days. |
| An existing member cannot pay again while their membership is active | By design (D-066). Checkout refuses with "This email already has an active membership... valid until <date>... buy a new plan once it expires" (matched by the email typed at checkout, and by the account when signed in). The member can pay online again the day after `expiry_date` (or once the status is `expired`). Autopay members do not pay manually - Razorpay charges each cycle and the webhook extends the expiry automatically. If a one-time payment is still captured for a covered member (for example a second tab paid at the same moment), it is never applied and is refunded automatically (reason `membership_active`; shown in Admin -> Payments -> Refund safeguard). For an early plan change, use the gym desk. |
| Typing on the checkout card preview does nothing | By design - the card on `/checkout` is an animated **Preview only** with no input fields. Real card/UPI details go only into Razorpay's secure hosted window. |
| UPI receipt not shown on `/payment/success` | The receipt appears only after `/api/payments/status` confirms the payment is `captured` with method `upi`. Pending, failed and card payments show the normal status screen instead. |

---

_Last updated: 2026-12-31 (D-046 T3 Guide mascot + Mechanic Agent + checkout card preview + UPI receipt; D-045 Razorpay payments funnel + test/live runbook; D-044 follow-up Member Login visibility fix; D-044 auth split, member lifecycle, member billing dashboard, offline payments; D-043 keep me signed in)._
