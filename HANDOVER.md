# CLUB T3 GYM — Handover

**Project:** Commercial 3D website for **Club T3 GYM — Sector 4 Branch, Shree Mansion, City Centre, Sector 4, Bokaro Steel City** (NoirDemons / NDE).
**Workspace:** `D:\SARIT\NOVEXA- NoirDemons\club t3 gym` (git repository, initialized 2026-12-26; commit created; push to `https://github.com/saritchakraborty09012012/Sample-Gym.git` was attempted).
**Status (2026-12-26):** Built, locally verified, and **live on Vercel** at `https://club-t3-gym.vercel.app` (Git integration from `saritchakraborty09012012/Sample-Gym` `main`; latest live commit `fe91b01`). Awaiting owner review, owner-supplied business facts, and Vercel environment variables. Live state is in `STATE.json`; decisions in `DECISIONS.md`; evidence in `LOG.md`.

## What is in the handover

- **Website (Next.js 16 App Router, TypeScript, Tailwind CSS 4):** home page with the scroll-driven 3D journey + Explore floor, plus static/SSR routes — `/join`, `/programs`, `/membership`, `/trainers`, `/gallery`, `/contact`, `/trial`, `/checkout`, `/account`, `/admin`, `/payment/success`, `/payment/failed`, `/privacy`, `/refunds`, `/terms`, `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`.
- **API routes:** `/api/health`, `/api/leads`, `/api/enquiries`, `/api/trials`, `/api/checkout`, `/api/payments/status`, `/api/payments/verify`, `/api/payments/webhook`, `/api/account/[action]`, `/api/admin/[resource]`.
- **3D experience:** 16 GLBs in `public/models/` (total 15.74 MB / 16,501,888 bytes), all APPROXIMATE procedural Blender 5.3.0 assets. The homescreen journey runs: NASA ISS night-sky photo (`public/images/journey-night-sky.webp`) → Shree Mansion night exterior (`T3_CITY_ShreeMansion_v01`) → staircase/doors (`T3_ENTRY_StairDoors_v01`) → gym interior (13 `T3_GYM_*` assets). Explore mode opens the finished gym floor directly at 6 camera zones.
- **Owner wall art (D-026):** the two images the owner supplied (ink warrior with sledgehammer, roaring tiger with dumbbells) are embedded as two framed prints on the gym back wall, above the grey wainscot and left of the TRAIN / TRANSFORM / THRIVE slogans — visible in the Explore "Slogan wall" zone. Originals are archived in `refs/owner_art/`. Placement is a design choice (the walkthrough video does not clearly show these prints); pending owner confirmation.
- **Entry-wall sentinel artwork removed (D-029):** the invented framed "Rising Sun Sentinel" (not in the walkthrough video) is gone from the 3D scene, `T3_GYM_ArtworkPanel_v01.glb`, public files and the gallery (DB row + `lib/site.ts` fallback + `scripts/db-seed.mjs` entry removed; backup `logs/db_cleanup_sentinel_gallery_2026-12-26.json`). The asset now contains only the two owner prints; 4 renders.
- **Live deployment on Vercel (D-030, 2026-12-26):** `https://club-t3-gym.vercel.app` (Vercel project `club-t3-gym`, Git integration from `saritchakraborty09012012/Sample-Gym` `main`). The first deployment served `public/` as a static site only (public files 200, every app route 404 `NOT_FOUND`) because the project was treated as non-Next.js; fixed by committing `vercel.json` (`framework: "nextjs"`, `buildCommand: "npm run build"`, commit `ede5677`). Vercel deployment for `ede5677` succeeded at 12:26 IST. **Vercel env vars are not configured**, so `/api/health` reports `db:false, supabase:false` and pages use safe fallbacks (payments disabled, plans hidden); no secrets were committed to Git.
- **Mobile fixes (D-025):** Explore no longer shows a black canvas when opened before the scroll journey reaches the doors (interior mounts directly when Explore is active, with an "Opening the floor…" pill while it streams); portrait camera framings fixed for Explore Strength, Explore Slogan wall, the `p = 0.89` journey keyframe and the S8 Cardio keyframes `p = 0.78/0.81/0.84` (camera stays inside the lane corridor).
- **Instagram icon (D-031, live in `fe91b01`):** every `@clubt3gym.sec4` link (shared footer on all pages + the social button/address card on `/contact`) now uses the inline `InstagramIcon` glyph instead of lucide's generic `Camera` icon (lucide-react 1.96 has no brand icon). All 16 live routes verified; see `qa/tmp/live-footer-instagram.png` and `qa/tmp/live-contact-instagram.png`.
- **Mobile bottom action bar (D-028, owner request):** on phones the sticky bar now reads **Call · WhatsApp · Membership** (third button links to `/membership`, card icon). **Free Trial stays everywhere else** — header CTA, mobile menu sheet, footer, homepage/journey CTAs.
- **Database cleanup (D-027):** a leftover temporary plan from an earlier integration-test run (`itest-plan-t95if3`, "Integration Test Plan (temp)", ₹999) had been publicly visible on `/membership` and `/checkout`; it was backed up to `logs/db_cleanup_itest_plan_2026-12-26.json` and deleted from `membership_plans`. The public catalogue is now empty of active verified plans (`/membership` says plans & prices are shared directly by the gym; `/checkout` says no verified plans are open for online purchase). Non-public residue from that old test run (28 `audit_logs` rows, QA member profile "ITest Member" / 9876500005) was left untouched.
- **Integrations kept disabled without keys:** Razorpay checkout, Meta Pixel/CAPI, SMS/OTP delivery, lead notification, admin seeding — all read from environment variables and fall back to disabled states/hidden UI. Mock payments work only in local non-production. No real money, messages or tracking events are sent.
- **Docs/registers:** `STATE.json`, `LOG.md`, `DECISIONS.md` (through D-031), `ASSET_MANIFEST.md`, `SOURCES.md`, `BLANK_FIELDS.md`, `FACTS.md`, `PLAN.md`/`CLUB_T3_OPENCODE_MASTER_PLAN.md`, `refs/owner_art/README.md`, `blender/assets/CREDITS_SHREE_MANSION.md`.

## How to run

```powershell
cd "D:\SARIT\NOVEXA- NoirDemons\club t3 gym"
npm install                 # only if node_modules is missing
npm run dev                 # local dev server (http://localhost:3000)
npm run typecheck           # tsc --noEmit
npm test                    # vitest unit tests (63 tests, 5 files)
npm run build               # production build (last log: logs/next_build.log)
npm run qa:snapshots        # desktop 1440x900 + narrow 390x844 snapshots -> qa/website/ (mock payments)
node qa/tools/mobile-shots.mjs all   # 390x844 mobile QA -> qa/website/mobile/ + report.json
```

`node qa/tools/mobile-shots.mjs` accepts `routes | journey | home | menu | explore | all`; it starts and stops its own dev server.

## Verification actually performed (2026-12-26, latest runs 11:00-12:05 IST)

- `npx tsc --noEmit` → exit 0.
- `npm test` → **63/63 tests pass** (5 files, 13 journey camera tests).
- `npm run build` → **exit 0** at 11:00:27 IST (`logs/next_build.log`), after the D-028 label change.
- `npm run qa:snapshots` (desktop 1440×900 + narrow 390×844, mock payments) → **17/17 desktop PASS, 4/4 mobile PASS, 0 server errors**, mobile menu open/close OK; fresh screenshots `qa/website/desktop-*.png`, `qa/website/mobile-*.png`; report `qa/website/report.json`.
- `node qa/tools/mobile-shots.mjs all` @ 390×844 (finished 11:07:47 IST) → **16 routes HTTP 200**, `overflowX` 0 on every route, **0 broken images**, **0 page/app errors**, **0 failed requests**; mobile menu opens/closes (10 links, 56 px targets; sheet still contains "05 FREE TRIAL" + "Free Trial"); **6 Explore zones** render with the sky overlay hidden; **16 journey screenshots** (0.30–1.00); 11 home sections. Only console entry = Playwright's own Node `TimeoutNegativeWarning` on `/refunds`. Full report: `qa/website/mobile/report.json`; screenshots in `qa/website/mobile/` (`explore-slogan-wall.png`, `explore-strength.png`, `journey-081.png`, `journey-089.png`, `vp-home.png`, etc.).
- **Live production (SSR) check of the 11:43 IST build, 12:03 IST (`next start`, since stopped):** `/api/health` HTTP 200 `{"ok":true,"db":true,"paymentsMode":"disabled","meta":{"pixel":false,"capi":false}}`; `/`, `/gallery`, `/membership`, `/checkout`, `/trial` all HTTP 200 with no `Integration Test Plan`, no `Rising Sun Sentinel` / `rising-sun-sentinel` / `original_artwork`; quick-actions nav = Call / WhatsApp / Membership (`/membership`); `/gallery` SSR has 7 `<figure>` cards and no sentinel; removed files `/images/gallery/rising-sun-sentinel.webp`, `/images/artwork/rising-sun-sentinel.jpg`, `/textures/original_artwork.png` all return 404. (The `next start` server was then killed; port 3000 is free.)
- **Live production check (800×606 built-in browser tab, narrow desktop window — not a phone):** fresh tab on `http://localhost:3000` shows header `Call + Free Trial` and bottom bar **`CALL WHATSAPP MEMBERSHIP`** (`/membership`), 0 console errors, 0 broken images. SSR checks on `/`, `/membership`, `/checkout`, `/trial`: HTTP 200, no "Integration Test Plan" string. Earlier built-in tab check on the 10:0x build: Explore rendered the interior (Turf lane, Slogan wall with both owner prints, Strength rack + bench) and journey headings/canvas at p = 0.70/0.84/0.89/0.96, 0 console errors. Phone-width proof remains the 390×844 Playwright harness.
- Owner artwork renders viewed in `blender/renders/T3_GYM_ArtworkPanel_v01/` (`owner_wall.png`, `owner_wall_angle.png`, `owner_warrior.png`, `owner_tiger.png`).
- DB cleanup evidence: delete returned exactly 1 row (`itest-plan-t95if3`); remaining `membership_plans` = `founding-19` only (`active=false`, `TERMS_PENDING`); backup `logs/db_cleanup_itest_plan_2026-12-26.json`.

## QA honesty — read this before publishing

- **3D asset QA gate: 0 passes.** The gate requires two independent fresh judge reports ≥ 86 with no hard fails per major asset. Every `qa/assets/*/iter_001` pack is `NOT_PASSED` (status files kept verbatim). Shree Mansion was re-judged at `iter_006` (61 + 60, still below gate) and **owner-accepted by eye (D-023)**; its shipped build is frozen.
- **`T3_GYM_ArtworkPanel_v01.glb` was rebuilt after its `iter_001` judgment** to add the owner prints (D-026), and rebuilt again on 2026-12-26 11:41 IST to remove the invented entry-wall sentinel (D-029). Current build contains only the two owner prints; **UNJUDGED**. Its 4 renders are available for a fresh blind judgment if the owner wants the gate pursued.
- Shree Mansion `iter_007` script edits are unbuilt WIP. City district and procedural sky GLBs were retired (D-024).
- **Website QA ≠ asset QA.** The mobile pass proves layout/navigation/loading, not photoreal asset quality.

## Not done / not verified

- **Live Vercel check (2026-12-26 12:26-12:28 IST, deployment for `ede5677`):** `https://club-t3-gym.vercel.app` `/`, `/gallery`, `/membership`, `/checkout`, `/trial` = HTTP 200 HTML; `/api/health` = HTTP 200 `{"ok":true,"db":false,...,"supabase":false,"database":false}` (no Vercel env vars set); `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/models/T3_GYM_ArtworkPanel_v01.glb` = 200; removed `/images/gallery/rising-sun-sentinel.webp` = 404 (Vercel's 404); `/gallery` SSR has 7 `<figure>` cards; no "Integration Test Plan", "Rising Sun Sentinel", "rising-sun-sentinel" or "original_artwork" in any checked page. GitHub commit status for `ede5677`: Vercel = success ("Deployment has completed").
- Nothing else is deployed/published; no custom domain is attached.
- **Live icon check (2026-12-26 12:36-12:44 IST, deployment `fe91b01`):** all 16 public routes at `https://club-t3-gym.vercel.app` return HTTP 200 and contain the Instagram glyph (`M16 11.37A4`) for every `@clubt3gym.sec4` occurrence (1 per page footer, 2 on `/contact`), 0 old `Camera` icons next to the handle. Playwright screenshots of the live footer and contact page reviewed.
- **Mobile 390x844 route QA (2026-12-26 12:41 IST, production build via `QA_MOBILE_SERVER=start node qa/tools/mobile-shots.mjs routes`):** 16/16 routes HTTP 200, 0 page/app errors, 0 failed requests; `qa/website/mobile/report.json` is now this routes-only report (journey/home/explore arrays empty). Full `all` rerun after D-029 could not complete under low commit memory: Turbopack dev crashed with allocation failure, and the production-server `all` run lost WebGL canvas after p=0.50 and hung when Chrome's GPU process crashed; it was killed. The last full `all` pass is the 11:07:47 IST run (pre-D-029).
- `tests/integration/run.mjs` was **not run** in this takeover (requires `.env.local` keys; it writes and cleans real Supabase rows). Its old leftovers were only partly cleaned: the public temp plan was deleted (D-027), while non-public audit rows + QA member profile remain.
- No real phone hardware test; live desktop evidence is 1440×900 Playwright (`qa:snapshots`) and an 800×606 built-in browser tab; phone-width evidence is 390×844 Playwright (`mobile-shots`).
- Supabase pooler is intermittently unreachable from this machine (`write CONNECT_TIMEOUT` after DNS + TCP succeed): pages fall back safely and stay HTTP 200, but dev-mode QA can record the app's own `[db] query failed` console line during a timeout (seen once at 10:41 and once at 10:55; absent in the final 11:02–11:07 runs).
- Owner wall-art placement is unconfirmed against the real gym.
- Blender **5.3.0** is installed (plan asked 5.3.1 — deviation D-002).

## Still needed from the owner (`BLANK_FIELDS.md`)

1. Membership plans, durations, prices, joining fees and inclusions; founding-offer terms (validity, eligibility, inclusions, seats).
2. Verified trainer profiles and photo consent; current programmes/facilities list; Sunitya Yoga schedule; Sunday hours.
3. GSTIN/billing entity; approved refund/cancellation policy text; privacy policy/grievance details; official Google listing URL.
4. Production keys/config: Vercel project environment variables if live DB/accounts/admin are wanted (`NEXT_PUBLIC_SUPABASE_URL`, anon key, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`/`DIRECT_DATABASE_URL`, `ADMIN_*`, `NEXT_PUBLIC_SITE_URL=https://club-t3-gym.vercel.app`), plus Razorpay, SMS/OTP (or Firebase), admin phone + passcode, Meta Pixel/CAPI, lead notification channel. (Vercel deployment itself works via the GitHub integration — no token needed.)
5. Confirmation of the two wall-art prints' hanging position (and artist/licence details if available).
6. Approval to deploy/publish.

## Suggested next steps

1. Owner reviews the mobile screenshots (especially `explore-slogan-wall.png`, `explore-strength.png`, `journey-081.png`, `journey-089.png`, `vp-home.png` for the new Membership bottom-bar button) and the owner-wall renders.
2. Confirm the two wall-art prints' hanging position; fill `BLANK_FIELDS.md`; when keys are provided, run `npm run test:integration` before enabling payments.
3. If quality sign-off matters, commission fresh blind judgments for the rebuilt artwork panel and any asset the owner wants raised toward the 86 gate.
4. On explicit publish approval, deploy and re-run `node qa/tools/mobile-shots.mjs all` against the deployed URL.

_Last updated: 2026-12-26._
