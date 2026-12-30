# Admin Dashboard — Owner & Staff Guide (D-032)

The staff dashboard lives at **`/admin`**. It is not linked from the public navigation, is disallowed in `robots.txt`, and every `/admin*` response sends `X-Robots-Tag: noindex, nofollow, noarchive`.

- Sign in: `https://club-t3-gym.vercel.app/admin` (local: `http://localhost:3000/admin`)
- Forgot password: `/admin/forgot-password`
- Reset password (opened from the email link): `/admin/reset-password`

Everything below is enforced on the server (`app/api/admin/**`), not only hidden in the UI. Every change is written to `public.audit_logs` with the acting admin's email.

---

## 1. Signing in

Admin accounts are Supabase Auth users (email + password) whose `public.profiles.role` is `admin`.

- **Keep me signed in** (D-043): the checkbox on the sign-in form is off by default. Off = the session lives in `sessionStorage` for that browser tab only; closing the tab signs you out. On = the session is kept in `localStorage` on this browser, survives closing the browser, and an expired access token is silently refreshed before the next admin request. The choice itself (not a password/token) is remembered for the next time the sign-in form is shown. Signing out clears both stores on this browser and revokes the browser session; other devices stay signed in. If a saved session can no longer be refreshed you are returned to sign-in with a "Your saved admin session has expired" notice.
- **Email is case-insensitive:** admin email fields convert capitals to lowercase automatically (sign-in, add admin, forgot password). Type the email in any case.
- A signed-in account without the admin role receives **"This account does not have admin access."** (HTTP 403 from the API).
- If an admin is removed while signed in, their next API call fails (403) and they are returned to the sign-in screen.
- `401` = missing/expired session; `403` = signed in but not an admin or missing a permission.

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
| Members | `memberships.view`, `memberships.manage` | View memberships; activate, mark expiring, expire, cancel |
| Payments | `payments.view` | View payments (read-only) |
| — refund | `payments.refund` | "Refund" action on the Members tab (also implies `payments.view`) |
| Plans | `plans.view`, `plans.edit` | View hidden/pending plans; create/edit plans, prices, seats, visibility |
| Offers | `offers.view`, `offers.edit` | View hidden/pending offers; create/edit offers and terms |
| Trainers | `trainers.view`, `trainers.edit` | View drafts; add/edit trainer profiles and photos |
| Gallery | `gallery.view`, `gallery.edit` | View unapproved items; add/edit/approve/delete images |
| Updates | `updates.view`, `updates.edit` | View drafts/scheduled updates; create/publish/schedule/delete updates and upload images |
| Admins | `admins.view`, `admins.manage` | See admin accounts; add/remove admins, edit names + permissions, send reset emails |
| Audit log | `audit.view` | Admin action history and payment webhook events |
| Exports | `exports.download` | "Export CSV" on the server and the per-table CSV/Copy actions for sections the admin can view |

Default set ticked when adding a staff admin (editable): `dashboard.view`, `leads.view`, `leads.edit`, `trials.view`, `trials.edit`, `enquiries.view`, `enquiries.edit`, `memberships.view`, `payments.view`, `updates.view`.

### Guards on admin management

- Only a super admin can create another super admin or change a super admin's flag/permissions.
- A non-super admin with `admins.manage` can only grant permissions they themselves hold, and cannot edit a super admin or an admin whose permissions exceed their own.
- Nobody can change their own permissions/super-admin flag or remove themselves.
- The **last super admin** cannot be demoted or removed.
- Removing an admin demotes the profile to `role = 'member'` and deletes their `admin_permissions` row in one transaction. The auth login remains as a normal member account; it has no admin access.
- Email uniqueness: if the email already belongs to a member account, that member is promoted to admin (existing password kept when the password field is left blank).
- `SUPABASE_SERVICE_ROLE_KEY` must be set on the server for adding/editing admins (otherwise the API answers 503 with a clear message).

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

- **`.local` logins cannot receive email.** Supabase rejects `admin@clubt3gym.local` as an invalid email address (`email_address_invalid`). The forgot-password page and the Admins-tab reset button show a clear message for this. To use email reset for yourself, add a real-email admin (e.g. your Gmail/company address) under **Admins → Add admin** and make it a super admin; or update the `.local` user's email in Supabase Auth → Users. Existing admins cannot have a password typed for them in the dashboard — only new admins get a temporary password field; existing admins use **Reset email** (real inboxes only).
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
5. **Create a real super-admin login for yourself** (optional): Admin → Admins → Add admin with your real email + a 6+ character password (or re-invite an existing real email), then remove/rename the `.local` login if desired.
6. **Database migration**: `0002_admin_dashboard.sql` was applied with `npm run db:migrate` (creates `admin_permissions`, `site_updates`, policies, indexes, and the `site-media` bucket). Re-running is idempotent.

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
| `GET/POST /api/admin/memberships` | `memberships.view` / `memberships.manage`; `action: "refund"` needs `payments.refund` |
| `GET /api/admin/payments` | `payments.view` |
| `GET/POST /api/admin/plans` | `plans.view` / `plans.edit` |
| `GET/POST /api/admin/offers` | `offers.view` / `offers.edit` |
| `GET/POST /api/admin/trainers` | `trainers.view` / `trainers.edit` |
| `GET/POST /api/admin/gallery` | `gallery.view` / `gallery.edit` |
| `GET/POST /api/admin/updates` | `updates.view` / `updates.edit` (`action: "delete"` to remove) |
| `GET/POST /api/admin/admins` | `admins.view` / `admins.manage` — actions `add`, `update`, `remove`, `send_reset` |
| `GET /api/admin/audit`, `/api/admin/webhooks` | `audit.view` |
| `GET /api/admin/export?type=…` | `exports.download` + the section's view permission |
| `POST /api/admin/upload` | `updates.edit` / `gallery.edit` / `trainers.edit` depending on `folder` |
| `GET /api/updates` | Public, no auth — live updates (safe fields only) |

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

---

_Last updated: 2026-12-26 (D-032)._
