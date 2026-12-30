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
6. **Database migrations**: `0002_admin_dashboard.sql` (creates `admin_permissions`, `site_updates`, policies, indexes, and the `site-media` bucket) and `0004_auth_members_billing.sql` (D-044: `account_registry`, profile/membership/payment columns, `t3_purge_removed_accounts()`, hourly `t3-purge-removed-accounts` pg_cron job) were applied with `npm run db:migrate`. Re-running is idempotent. If you apply them in the Supabase dashboard instead, paste the files from `supabase/migrations/` into **SQL Editor** in order (0001 → 0004). The D-044 migration needs the `pg_cron` extension available on your Supabase project (enabled by the migration).

---

## 7. Vercel environment variables

The live deployment currently has **no environment variables**, so `/admin` shows "Supabase auth is not configured" and `/api/health` reports `db:false, supabase:false`. Add these in **Vercel → Project `club-t3-gym` → Settings → Environment Variables** (Production; values from your local `.env.local`, never commit them) and redeploy:

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Admin login, reset emails, uploads, public updates API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) | Admin login, forgot-password email request, public updates |
| `SUPABASE_SERVICE_ROLE_KEY` | Add/edit admins, image uploads (server-only — never prefix with `NEXT_PUBLIC_`) |
| `DATABASE_URL` / `DIRECT_DATABASE_URL` | All admin data tables, leads/trials/enquiries, plans, updates |
| `NEXT_PUBLIC_SITE_URL` (optional on Vercel) | Canonical URLs, sitemap, robots, reset link origin fallback. On Vercel it auto-uses the system production domain (`club-t3-gym.vercel.app`); set it only when a custom domain is attached. Locally `.env.local` keeps `http://localhost:3000`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Only used by `npm run admin:create` (not by runtime login) |
| Optional: `RAZORPAY_*`, `META_*`, `SMS_*`, etc. | Payments / tracking / notifications stay disabled until provided |

After adding variables, trigger a new deployment (Vercel redeploys automatically on the next push, or use **Redeploy**). Then check `https://club-t3-gym.vercel.app/api/health` → `db:true`, `supabase:true`.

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
| Online plan purchase not available in member dashboard | Online payments are disabled until Razorpay keys are configured. Member plan actions record a request; settle it at the desk with **Payments → Record offline payment**. |

---

_Last updated: 2026-12-30 (D-044 auth split, member lifecycle, member billing dashboard, offline payments; D-043 keep me signed in)._
