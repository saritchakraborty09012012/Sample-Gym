# CLUB T3 GYM - Decisions Log

Format: `D-###` | date | decision | rationale | status.

## D-001 - Workspace boundary confirmed
- **Date:** 2026-12-25
- **Decision:** The project workspace is `D:\SARIT\NOVEXA- NoirDemons\club t3 gym` (the folder named `club t3 gym`). It was confirmed empty at session start. All project outputs, caches we control, models, renders, QA, website source and logs stay inside it.
- **Boundary handling:** The two user-attached videos were read from the paths supplied in the prompt and copied unmodified to `refs/source_videos/`. The installed Blender executable/addon and Chrome were used through their applications as the master plan requires. No unrelated folders/projects were inspected.
- **Status:** Accepted.

## D-002 - Blender version discrepancy (5.3.0 installed vs 5.3.1 required)
- **Date:** 2026-12-25
- **Finding:** `blender.exe --version` and Blender's own version API both report `5.3.0` (build 2026-11-10, hash `02f0899d78e3`). The Windows uninstall registry entry also reports 5.3.0. The plan requires 5.3.1 and forbids silent substitution.
- **Decision:** Proceed with the installed Blender 5.3.0 application for asset production and record the version gap prominently in `STATE.json`, `BLANK_FIELDS.md`, `ASSET_MANIFEST.md`, QA reports and `HANDOVER.md`. Do not claim 5.3.1 anywhere. Any 5.3.0-only compatibility finding is documented. Owner to supply 5.3.1 before final release if strict version compliance is mandatory.
- **Status:** Accepted with recorded deviation.

## D-003 - Blender MCP transport in this session
- **Date:** 2026-12-25
- **Finding:** The session tool catalog exposes `browse` (Chrome MCP) but no Blender MCP tool. However, the installed Blender 5.3 user configuration already contains the `blender_mcp_addon` (Blender MCP) with its socket server (default `127.0.0.1:9876`).
- **Decision:** Launch the installed Blender 5.3 GUI application with `blender/scripts/mcp_bridge_bootstrap.py`. That bootstrap enables the installed addon, enables its script capability for this local session, starts the addon's socket server, and records status evidence to `logs/blender_mcp_status.json`. `blender/scripts/mcp_client.py` speaks the addon's native JSON capability protocol (`blender.get_scene`, `blender.execute_script`, etc.). No headless `blender --background` / standalone `bpy` substitute is used for asset production.
- **Status:** Accepted; documented alternative per plan section 0.2.

## D-004 - Second attached video identified (CONCEPT Studio city-generator promo); data strategy
- **Date:** 2026-12-25
- **Finding:** `Video-17866.mp4` (30.29 s, 720x1280, 30 fps) is a screen-capture promo titled "Real Tokyo in Blender. Guess how long it took." It shows a map area-selection panel generating a city mesh in Blender in "21.6 seconds" ("Shibuya, 198k tiles, street-level, no API key"), credited on-screen to "CONCEPT Studio" and listing Blender, SketchUp, Unreal Engine, Cinema 4D, Maya, 3ds Max, Unity, Rhino, Houdini. It does not identify the add-on's exact product/licence name in the frames inspected.
- **Decision:** Do **not** install or use that add-on/tool. Its product identity, licence, data source and Google Maps/Street View compliance are unverified, and it is not needed for a 600 m city. City geometry will use OpenStreetMap (ODbL, attribution recorded) plus procedural/ manual modelling for the hero block. Google Maps 3D tiles / Street View imagery will not be extracted, cached or traced.
- **Status:** Accepted.

## D-005 - Original artwork only in place of copyrighted wall mural
- **Date:** 2026-12-25
- **Finding:** The supplied gym video's feature wall carries a large anime/manga character mural (green-haired swordsman) and the video includes identifiable visitors, staff, a police officer and inauguration decorations (balloons, ribbon).
- **Decision:** Do not reproduce the character mural, identifiable people, or temporary inauguration decor as permanent gym features. Create an original "athletic warrior / rising sun ink" illustration procedurally in brand colours (voltage lime, orange, vermilion, off-white, ink black). Interiors are populated with equipment only.
- **Status:** Accepted.

## D-006 - Fact handling and hidden-by-default policy
- **Date:** 2026-12-25
- **Decision:** Seed-supplied business data enters `FACTS.md` as `SUPPLIED` until a primary source is retrieved. Unverified membership prices/offer terms are never shown in public purchase UI; the founding offer stays `TERMS_PENDING`, `active=false` until the owner confirms terms. Unknown hours (e.g., Sunday) remain blank and do not drive the live open/closed status. No fabricated reviews/testimonials/trainer claims.
- **Status:** Accepted.

## D-007 to D-016 - Earlier build decisions (restored summary)
- **Date:** 2026-12-25
- **Note:** These entries were made in the exported earlier session; the detailed text was not carried into this file after takeover. Restored from the session checkpoint:
  - **D-007** Supabase backend `club-t3-gym` (project ref `ijrbzqzovqizqfruxwko`), schema + RLS; secrets live only in `.env.local` and are never printed in logs/docs.
  - **D-008** Background Blender socket server on `127.0.0.1:9877` (`blender/scripts/mcp_bg_server.py`) with `blender/scripts/_runner.py` dispatch via `blender/scripts/ext_*.py` wrappers and `mcp_client.py exec <script> <timeout_sec>`; Python modules are reloaded on mtime.
  - **D-009** Payments modes `disabled | razorpay | mock` (default disabled); Razorpay enabled only with tested live keys; `founding-19` offer/plan stays `hidden` / `TERMS_PENDING`.
  - **D-010** City context uses OpenStreetMap data with ODbL attribution; `T3_CITY_BokaroDistrict_v01` is APPROXIMATE massing.
  - **D-011** Original asset plan had 18 Blender assets under `T3_<zone>_<asset>_v01` naming (16 remain shipped after D-024).
  - **D-012** The second attached reel informed city-massing only; no third-party add-on or data was used (see D-004).
  - **D-013** `blender/scripts/t3_city.py` fast procedural district builder for the 600 m city context.
  - **D-014** Sky atmosphere v2 cloud deck built procedurally (asset later retired, D-024).
  - **D-015 / D-016** Details not preserved in this file after the takeover export.
- **Status:** Superseded in part by D-023 / D-024.

## D-017 - Night-photoreal Shree Mansion rebuild matched to the real night street photo
- **Date:** 2026-12-25
- **Decision:** Rebuild the Shree Mansion exterior and street environment (`T3_CITY_ShreeMansion_v01`) as a night scene matched against the owner's real night photo `refs/building/real/clubt3_ext_02.png` (reference/QA only, never shipped). Scripts `blender/scripts/t3_mansion*.py`, rolled up by `t3_build_exterior.py`.
- **Status:** Superseded by owner acceptance of the iter_006 render (D-023); QA gate not met (D-022).

## D-018 - Tenant names on the 3D exterior (owner-approved typographic approximations)
- **Date:** 2026-12-25
- **Decision:** At the owner's request the 3D facade carries typographic approximations of the visible tenant names KISNA, IPEC and CLUB T3 GYM. They are not the tenants' real logos; no real people/faces, vehicle plates or mascots are reproduced (car plate is the placeholder `JH 09 CT 0001`). Public site copy keeps only the factual landmark phrase "above Kisna Jewellers".
- **Status:** Accepted.

## D-019 - Night-photoreal Shree Mansion rebuild driven from the real night photo (takeover)
- **Date:** 2026-12-25
- **Context:** The owner supplied the real night street photo of Shree Mansion (saved for QA in `refs/building/real/clubt3_ext_02.png`) and said the exterior looked unreal. An earlier in-progress night rebuild (`t3_mansion*.py`) failed on `KeyError: 'pot'` because the plant pots read env mats from the house mats dict.
- **Decision:** Continue the procedural night rebuild: fix the `_plant` mat lookup, move the KISNA fascia face panel in front of its backing box, brighten gym row / showroom bays, add glass glare overlay + 3D showroom counters and busts, replace the flat pastel bay posters with a generated lit showroom interior texture (`make_showroom_bay`), move the black gym filler block behind the interior back walls, darken neighbours, lower fill lights, reposition the foreground car, trim scooter count and lamp states, soften puddles.
- **Status:** Historical. Single-judge self-review scores 71 -> 79 -> 81 (< 86 gate) recorded in `iter_002/judge_1.json`, `iter_004/judge_2.json`, `iter_005/judge_3.json`.

## D-020 - Public GLB size budget via embedded-image re-encode
- **Date:** 2026-12-25
- **Finding:** After the night rebuild the owned GLBs totalled ~40.8 MB (journey budget 35 MB) and the hero GLB broke the 8 MB per-load budget.
- **Decision:** Keep `blender/exports/*.glb` as masters. Add `scripts/optimize-glb.py` that re-encodes only embedded raster images (resize to max 1024 px, JPEG q82, alpha PNGs kept as PNG) inside the public copies. Mesh data untouched.
- **Result:** `public/models` went 40.75 -> 27.99 MB after the iter_006 build; then 15.56 MB after retiring the city + sky assets (D-024).
- **Status:** Accepted.

## D-021 - Honest parity score below the quality gate (do not fake a pass)
- **Date:** 2026-12-25
- **Finding:** Single-judge parity passes against the real night photo scored Shree Mansion iter_002 = 71, iter_004 = 79, iter_005 = 81 (no hard fails at iter_004/005). The plan needs >= 86 from two independent judges.
- **Decision:** Record the scores as failed iterations and do NOT claim a pass.
- **Status:** Superseded by D-022 (fresh independent judging) and D-023 (owner accepted the build).

## D-022 - Fresh independent blind judging: iter_001 and iter_006 NOT_PASSED
- **Date:** 2026-12-26
- **Finding:**
  - `iter_001`: judge_01 = 57, judge_02 = 64, hard_fails 0 -> NOT_PASSED.
  - `iter_006` (rebuilt night exterior, full build 831 s): two fresh independent blind judges scored **61** and **60** / 100, hard_fails `[]` -> NOT_PASSED (`qa/assets/T3_CITY_ShreeMansion_v01/iter_006/judge_01.json`, `judge_02.json`, `status.json`).
  - The iter_006 judges agreed on: dark/invisible upper storeys, blown-out flat showroom bays, pitch-black road foreground, slate/too-wide T3 sign box, over-hot crimson IPEC, bright KISNA LED grid, generic gym neon, boxy car, uniform scooters, framing crops car/scooters, crude hoarding, invisible scaffold.
  - iter_007 texture + facade + street + lighting edits were then written to the scripts (`make_mansion_textures.py`, `t3_mansion_facade.py`, `t3_mansion_street.py`, `t3_mansion.py`, `t3_build_exterior.py`) but were **not built or judged** (a Blender geometry dry-run over the MCP server passed: 2411 parts, bounds x -95..95 y -28.5..56 z -8..76).
  - Earlier `iter_001` blind judgments for the other 17 assets also all failed (scores 35-72, see `ASSET_MANIFEST.md`); they were not iterated.
- **Decision:** Keep all judge JSONs and status files verbatim; never claim a QA pass. The QA gate (>= 86 twice, no hard fails) is **not met for any asset**.
- **Status:** Open / honestly recorded.

## D-023 - Owner accepts the Shree Mansion night render as "good enough"; model frozen
- **Date:** 2026-12-26
- **Context:** The owner reviewed the `three_quarter` render from iter_006 and said the building is good enough and no further work should be done on it ("iss building me kuchh aur nhi krna tumko"). The owner also said the site is now a night story: drone shots cannot show buildings well, only lights above the clouds, so the 3D city model is not needed and the large Blender asset should be removed to keep the site lightweight.
- **Decision:** Stop building/iterating `T3_CITY_ShreeMansion_v01`. The shipped `public/models/T3_CITY_ShreeMansion_v01.glb` (6.66 MB, 6,979,104 bytes) and the six renders in `blender/renders/T3_CITY_ShreeMansion_v01/` stay exactly as built in iter_006 (07:41-07:44). The iter_007 script edits are left in the workspace as **unbuilt, unjudged WIP** and must not be assumed to match the shipped GLB.
- **Status:** Accepted by owner; QA gate formally not met (D-022).

## D-024 - Journey night-flight cutover: 3D city and 3D sky retired, NASA public-domain night photo used
- **Date:** 2026-12-26
- **Decision:**
  - Remove `T3_CITY_BokaroDistrict_v01.glb` (8.77 MB) and `T3_CITY_SkyAtmosphere_v01.glb` (3.66 MB) from `public/models/` and `blender/exports/`; delete their unused gallery exports `bokaro-district.webp`, `golden-hour-sky.webp`.
  - The journey's above-clouds segment (scroll 0 -> ~0.405) is now a real night aerial photo backdrop: **NASA ISS Expedition 23 crew image `ISS023-E-029061`** (NASA/Johnson Space Center, public domain), cropped from the original 4256x2913 frame to 2400x1350 and saved as `public/images/journey-night-sky.webp` (299,718 bytes, WebP q82). The `journey-poster.webp` (1600x1000, 141,782 bytes) is generated from it. Full provenance in `SOURCES.md`.
  - `JourneyCanvas.tsx` no longer loads `MODELS.sky` or `MODELS.city`; `ReadyProbe` signals ready. `Journey.tsx` layers the photo above the canvas with `skyAmount(p)` (1 until 0.345, smooth cross-fade to 0 at 0.405) plus a slow push-in; the 3D Shree Mansion street scene takes over underneath. The cloud white-out flash at p 0.14 is removed (door flash at 0.593 stays); the speed-line dive overlay stays.
  - Story copy updated to night-time: chapter names/copy in `lib/site.ts` and `scripts/db-seed.mjs` ("Night sky", "Night flight above the clouds", "lights of Bokaro Steel City"); `JourneyFallback.tsx` alt/kicker updated; evening-lights toggle labels no longer say golden hour.
  - Site weight: `public/models` 27.99 MB -> **15.56 MB** (16 GLBs, largest ShreeMansion 6.66 MB).
- **Status:** Accepted and implemented (2026-12-26). `src`/`next build` pass; screenshots `qa/website/nf2-p0{33,36,39,40,42}.png` and `qa/website/nightflight-p0{02,14,33}.png` show the photo backdrop and the cross-fade.

## D-025 - Mobile-first polish pass, Explore decoupled from scroll, portrait camera framing fixes
- **Date:** 2026-12-26
- **Context:** The exported session stopped at its free limit in the middle of the owner-requested mobile pass ("make the site equally mindblowing in phone also"). On disk (ahead of the old STATE/LOG) the pass had already moved component classes into `@layer components`, added `--header-bar` / `--header-h` / `--action-bar-h`, `viewportFit: 'cover'`, 16 px `.field` on phones, 44 px tap targets, the `.animate-swipe-cue` cue, and `adaptiveFov()` + `PORTRAIT_FOV_CAP = 76` in `components/journey/journeyData.ts` with unit tests. Two defects remained on phones: (1) tapping **Explore** before the scroll journey reached the doors showed a **black 3D canvas** — `InteriorLayer` only mounted at `stage >= 4`, only showed at `progress >= 0.592`, and `Atmosphere` used the scroll progress for lights/fog/background; (2) several camera framings put the lens against orange columns or missed their subject.
- **Decision:**
  - `JourneyCanvas.tsx`: `MansionLayer` / `StairsLayer` hidden while `explore`; `InteriorLayer` mounts when `stage >= 4 || explore`, is visible when `explore || progress >= 0.592`, mounts the 13 equipment instances when `explore || stage >= 5`, and reports `onBaseReady` / `onEquipReady` through `LoadProbe` inside each Suspense boundary; `Atmosphere` uses `p = explore ? 1 : progress`. `Journey.tsx` tracks `baseReady && equipReady` and shows the "Opening the floor…" pill while the floor streams.
  - `EXPLORE_ZONES` (mobile portrait is capped at 76° vertical, ~40° horizontal): `strength` moved from `[0.9, 1.8, -6.4]` (inside/behind the column at x=1.3, z=-6.8) to `[1.85, 1.8, -7.3] → [4.2, 1.1, -9.55]` (bench + squat rack); `signage` ("Slogan wall") moved to `[-3.62, 1.82, -7.95] → [-3.62, 1.78, -14.35]`, square-on to the back wall so the owner prints and TRAIN / TRANSFORM / THRIVE all fit in the portrait FOV (`[0.1, 1.9, -4.6] → [-0.2, 1.9, -14.3]` was looking at the blank lane end).
  - Journey keyframe `p = 0.89` moved from `[1.0, 1.66, -10.2]` (9 cm from the column face at x=1.09..1.51, z=-9.99..-10.41 → near-black frame in chapter 11 Membership) to `[0.6, 1.7, -7.8] → [4.2, 1.05, -12.6]` (studio corner).
- **Evidence:** `npx tsc --noEmit` exit 0; `vitest run` 63/63 (incl. 13 journey tests); `node qa/tools/mobile-shots.mjs all` at 390×844: 16 routes HTTP 200, `overflowX` 0 on every route, 0 broken images, 0 app errors, 0 failed requests, menu opens/closes, 6 Explore zones rendered, 16 journey screenshots. Screenshots in `qa/website/mobile/` (`explore-*.png`, `journey-*.png`, `home-*.png`, `route-*.png`). The only console entries are Playwright's own Node `TimeoutNegativeWarning`.
- **Status:** Implemented. This is website QA only — it does not change the 3D asset QA gate status (D-022).
- **Addendum (2026-12-26, later takeover checks):**
  - **S8 Cardio framing:** `p = 0.78` eased to the lane centre `[0.7, 1.7, -6.4] → [-0.4, 1.15, -12.0]` so the CARDIO caption opens on the lane; `p = 0.81` moved to `[-0.8, 1.7, -3.4] → [-4.4, 1.05, -7.2]` and `p = 0.84` to `[-0.6, 1.65, -5.0] → [-4.6, 1.05, -8.6]` (old 0.84 `[-2.6, 1.65, -4.9]` removed) so the camera stays inside the lane corridor (columns at x = ±1.3). `qa/website/mobile/journey-081.png` / `journey-084.png` now show the spin bikes / cardio strip instead of a column face.
  - **Desktop + narrow re-check:** `npm run qa:snapshots` (1440×900 desktop and 390×844 narrow, mock payments): **17/17 desktop PASS, 4/4 mobile PASS, 0 server errors**, mobile menu open/close OK; fresh captures `qa/website/desktop-*.png` and `mobile-*.png`, report `qa/website/report.json`.
  - **Console-noise correction:** the "only TimeoutNegativeWarning" note above was incomplete. When the Supabase pooler times out (it is intermittently unreachable from this machine; DNS resolves, TCP 5432/6543 accepts, then `write CONNECT_TIMEOUT`), the dev-mode mobile harness also records the app's own `[db] query failed … CONNECT_TIMEOUT` console line (and a Node `TimeoutNegativeWarning`) on routes that query the DB. Pages still return HTTP 200 with fallback content, 0 page errors, 0 broken images, 0 failed requests. The production build was rebuilt after the DB cleanup (D-027).
  - **DB hygiene:** see D-027.

## D-026 - Owner-supplied wall art added to the gym interior (two framed prints on the back wall)
- **Date:** 2026-12-26
- **Context:** The owner attached two images and wrote: "these 2 original images on the walls of the interior of the gym i hope you added wherever they are supposed to be as shown in the video". They were recovered from the exported session's message attachments (`session_message.id = msg_2b0450dce001f9TxTjfnXtBPkf` in the local OpenCode DB) as `refs/owner_art/owner_art_warrior_896x1200.jpg` (179,229 B — ink warrior raising a sledgehammer before a red sun) and `owner_art_tiger_896x1200.jpg` (241,299 B — roaring tiger holding dumbbells before a red sun). `PLAN.md` had said not to copy a warrior mural from the video, and the walkthrough video (`refs/gym_video/INDEX.md`) only clearly shows the copyrighted green-haired swordsman mural in the anteroom; the two owner prints are **not clearly visible in the video**, so the real hanging positions are unverified.
- **Decision:** Treat the two images as the gym's own artwork supplied by the owner and show them as two framed portrait prints in the 3D interior: back wall, above the grey wainscot, left of the TRAIN / TRANSFORM / THRIVE slogan (Blender x = -5.42 and -4.42, y = L-0.05 = 14.35, print centre z = 1.72, art 0.80 × 1.071 m, same black frame / volt accent / label plate / picture light as the in-house print). Implementation: `t3_env._framed_panel()` + `build_owner_wall_art()`; textures `blender/assets/textures/owner_art_warrior.jpg`, `owner_art_tiger.jpg` (byte-identical copies); `_runner.build_artwork()` joins sentinel + owner prints into the existing `T3_GYM_ArtworkPanel_v01.glb` (entry sentinel unchanged) and renders 8 views (`matched`, `front`, `side`, `three_quarter`, `owner_wall`, `owner_wall_angle`, `owner_warrior`, `owner_tiger`). `scripts/optimize-glb.py` trimmed the public copy from 2.55 MB to 0.49 MB; `public/models` is now 16 GLBs / 15.89 MB (16,663,000 bytes). Explore "Slogan wall" camera reframed (D-025) so the prints and slogans appear together in the live scene.
- **Honest limits:** The placement is a design choice, not a verified match to the real gym or the video; the prints are shown exactly as supplied (no retouch, crop or colour edit); ownership/licence of the two images rests on the owner having supplied them for their own gym; the asset was rebuilt **after** the failed `iter_001` blind judgments, so the current build is **UNJUDGED** and the QA gate (D-022) remains unmet. If the owner wants them elsewhere, change `xs` / `z0` / `y0` in `t3_env.build_owner_wall_art()` and re-run `python blender/scripts/mcp_client.py exec blender/scripts/art_artwork.py 900`, then `python scripts/optimize-glb.py public/models/T3_GYM_ArtworkPanel_v01.glb`.
- **Status:** Implemented (2026-12-26); hanging position pending owner confirmation.

## D-027 - Leftover integration-test plan removed from the live database (public /membership + /checkout)
- **Date:** 2026-12-26
- **Context:** Fresh `qa:snapshots` screenshots showed a public plan **"INTEGRATION TEST PLAN (TEMP)" — ₹999** on `/membership` ("Current plans — Choose your membership") and `/checkout`. A read-only query against the configured Supabase project (`membership_plans`) found exactly one such row: `slug = itest-plan-t95if3`, `id = e21dc973-b34a-4122-8653-495c771f6af4`, `active = true`, `terms_status = VERIFIED`, `price_inr = 999`, `duration_months = 1`, created `2026-12-25 09:59:29 UTC`. It is the temporary plan created by `tests/integration/run.mjs` (`PLAN_NAME = 'Integration Test Plan (temp)'`) during the earlier exported session; the script's `finally` cleanup did not remove it. 0 memberships and 0 payments referenced it. The only other plan row was `founding-19` (`active = false`, `TERMS_PENDING`), correctly hidden.
- **Decision:** Row backed up to `logs/db_cleanup_itest_plan_2026-12-26.json` and deleted by exact `id` + `slug` + `name` match (`delete … returning`). No code, schema or other data was changed. Not deleted: 28 `audit_logs` rows from the 2026-12-25 test run and the QA member profile (`full_name = "ITest Member"`, phone `9876500005`) — not public-facing; recorded for the owner / the integration test's own cleanup.
- **Evidence:** Delete returned that single row; remaining `membership_plans` = `founding-19` only. `npm run build` exit 0 (`logs/next_build.log`); fresh `qa:snapshots` (17/17 desktop + 4/4 mobile PASS, 0 server errors, 11:02 IST) + `mobile-shots all` (16 routes 200, 0 page/app errors, 11:07 IST) screenshots show `/membership` with the honest "Current plans & prices are shared directly by the gym." state and `/checkout` with "No verified plans are open for online purchase yet." — no test plan anywhere in the site.
- **Note:** The Supabase pooler is intermittently unreachable from this machine (`write CONNECT_TIMEOUT`; DNS resolves and TCP connects, then the write times out). Public pages fall back gracefully; the mobile harness can log the app's `[db] query failed` console line on DB-backed routes during those runs.
- **Status:** Cleaned (2026-12-26). Public pricing must stay empty until the owner supplies real plans (rule 2; `BLANK_FIELDS.md`).

## D-028 - Mobile quick-action bar primary CTA changed from Free Trial to Membership (owner request)
- **Date:** 2026-12-26
- **Context:** The owner sent a screenshot of the sticky bottom mobile quick-action bar (`Call | WhatsApp | Free Trial`) and asked: "yaha wale me free trial ki jagah membership kr do. baaki jagah free trial thik he" — change Free Trial to Membership in this bar only; keep Free Trial everywhere else.
- **Decision:** `components/site/MobileActionBar.tsx` only: the third CTA is now **Membership** linking to `/membership` with the `CreditCard` icon (was `/trial` + `CalendarCheck` + "Free Trial"), same volt button styling. Untouched: header "Free Trial" CTA, mobile menu sheet "05 FREE TRIAL" link + "Free Trial" button, footer "Free Trial Enquiry", homepage/journey/CTA-band "Book a free trial" buttons, `lib/site.ts` nav. Note `/membership` currently shows the honest "prices shared directly by the gym" state because no verified plans exist yet (D-027).
- **Evidence:** `npx tsc --noEmit` exit 0; `npm test` 63/63 pass; `npm run build` exit 0 at 11:00 IST (`logs/next_build.log`). Fresh QA 11:02–11:07 IST: `qa:snapshots` 17/17 desktop (1440×900) + 4/4 mobile (390×844) PASS, 0 server errors, menu open/close ok; `mobile-shots all`: 16 routes HTTP 200, `overflowX` 0, 0 broken images, 0 page/app errors, 0 failed requests, menu sheet links unchanged (10 links, "05 FREE TRIAL" / "Free Trial" present), 6 Explore zones, 16 journey screenshots, 11 home sections; the only console entry is Playwright's own Node `TimeoutNegativeWarning` on `/refunds`. Screenshots viewed: `qa/website/mobile/vp-home.png`, `qa/website/mobile-home.png` / `home-*.png`, `qa/website/desktop-membership.png`, `desktop-checkout.png` — bottom bar reads `CALL WHATSAPP MEMBERSHIP` with card icon, header still reads `Free Trial`. Live production build on `http://localhost:3000` (fresh built-in browser tab, 800×606): quick actions = `CALL WHATSAPP MEMBERSHIP`, third link `/membership`, 0 console errors, 0 broken images, header CTA still `Free Trial`.
- **Status:** Implemented (2026-12-26). This is a website label/link change only — no 3D assets, facts, prices or integrations changed.

## D-029 - Invented entry-wall "Rising Sun Sentinel" artwork removed (owner asked: exact or nothing)
- **Date:** 2026-12-26
- **Context:** The owner sent a screenshot and asked "ye kya he ? kaha se aa rha he ? ye to video me nhi he. either exact daalo, nhi to mt daalo". The screenshot showed the framed "Rising Sun Sentinel" illustration that was rendered on the gym entry feature wall and listed in the gallery. That artwork is an **invented in-house procedural illustration** (procedural screenprint-style faceless armoured sentinel with a staff before a coral sun), generated by `blender/scripts/make_artwork.py` into `blender/assets/textures/original_artwork.png`, placed on the entry wall by `t3_env.build_artwork_panel()` / `_framed_panel()` and added to the `T3_GYM_ArtworkPanel_v01` GLB and the public gallery (DB row + `lib/site.ts` fallback + `scripts/db-seed.mjs` seed). It is not in the walkthrough video and cannot be replaced by an exact copy (the video's mural is copyrighted; not reproducible per rule).
- **Decision:** Remove it entirely (owner chose "mt daalo"):
  - Blender build (`_runner.build_artwork`): only `t3_env.build_owner_wall_art(m)` (the two owner-supplied prints) is joined; the gallery-wall stage boxes, sentinel spot/fill/wall-wash lights and the sentinel-only render views (`matched`, `front`, `side`, `three_quarter`) are removed. `_runner.py` extra_info records `entry_wall_artwork: none - ... (D-029)`.
  - `blender/scripts/t3_env.py`: `build_artwork_panel()` and `_art_mat()` removed; unused import removed from `blender/scripts/t3_build_interior.py`.
  - Files removed from disk: `public/images/gallery/rising-sun-sentinel.webp`, `public/images/artwork/rising-sun-sentinel.{jpg,webp}` (dir removed), `public/textures/original_artwork.png`, `blender/assets/textures/original_artwork.png`, stale sentinel renders (`front.png`, `side.png`, `matched.png`, `three_quarter.png`). `blender/scripts/make_artwork.py` is kept only as unused retired source (docstring marked RETIRED).
  - Website copy/data: `lib/site.ts` `GALLERY_FALLBACK`, `scripts/db-seed.mjs`, gallery page copy ("In-house 3D reconstructions and reference stills…", "About these images" note) and `app/(site)/terms/page.tsx` IP clause updated (no more "original artwork" wording); `scripts/make-site-images.py` no longer generates the gallery webp from the artwork.
  - DB `public.gallery_media`: row "Rising Sun Sentinel — original artwork" (id `e595dd90-e102-4d45-9b4b-f4e98309963c`, image `/images/gallery/rising-sun-sentinel.webp`) backed up to `logs/db_cleanup_sentinel_gallery_2026-12-26.json` and deleted by exact id + title + image_url; remaining 7 rows are the other gallery items.
  - Rebuilt `T3_GYM_ArtworkPanel_v01` via MCP (`python blender/scripts/mcp_client.py exec blender/scripts/art_artwork.py 600`): GLB master 490,420 B; public copy 353,068 B after `python scripts/optimize-glb.py`; GLB images = only `owner_art_warrior` / `owner_art_tiger`; no sentinel material/texture; 4 renders (`owner_wall`, `owner_wall_angle`, `owner_warrior`, `owner_tiger`). Public models total: 16 GLBs / 16,501,888 bytes (15.74 MB).
  - Honest limits: the asset was rebuilt after its `iter_001` judgment, so it remains **UNJUDGED**; QA gate (D-022) still 0 passes.
- **Evidence:** `npx tsc --noEmit` exit 0; `npm test` 63/63; `npm run build` exit 0 (11:43 IST, `logs/next_build.log`); fresh `npm run qa:snapshots` **17/17 desktop + 4/4 mobile PASS, 0 server errors** (rerun after a transient dev-server connect failure; gallery route now shows 7 items, no sentinel); GLB contains no sentinel/original_artwork/RisingSun strings.
- **Status:** Implemented (2026-12-26). The invented artwork is gone from the 3D scene, GLB, public files and gallery.

## D-030 - Vercel 404 fixed: `vercel.json` forces the Next.js framework preset
- **Date:** 2026-12-26
- **Context:** The owner connected `https://github.com/saritchakraborty09012012/Sample-Gym` to a Vercel project named `club-t3-gym` and sent a screenshot of `https://club-t3-gym.vercel.app` showing Vercel's `404: NOT_FOUND`. Probing showed static files under `public/` were served (e.g. `/models/T3_GYM_ArtworkPanel_v01.glb` -> 200) while `/`, `/api/health`, `/gallery`, `/robots.txt`, `/manifest.webmanifest` all returned Vercel's plain `NOT_FOUND` (79 bytes); `/public/...` and `/package.json` were 404. GitHub commit statuses showed the Vercel deployment for commit `81b6d41` completed ("success") in about 50 seconds. This matched Vercel treating the project as a static site ("Other" framework preset, output = `public/`) instead of running the Next.js builder. Root-cause setting mismatch is in the Vercel project settings (the repo itself has `package.json` with `next@16.5.3`, `build: next build`, `next.config.ts` at root, no `vercel.json` or middleware).
- **Decision:** Add root `vercel.json` so the repository itself declares the framework (Vercel docs: `framework` overrides the Framework in Project Settings; `buildCommand` overrides Build Command in Project Settings):
  ```json
  {
    "$schema": "https://openapi.vercel.sh/vercel.json",
    "framework": "nextjs",
    "buildCommand": "npm run build"
  }
  ```
  Committed as `ede5677` and pushed to `main`. No dashboard access or Vercel token was available locally (`%APPDATA%\com.vercel.cli\Data` has no auth file; no `VERCEL_TOKEN`); the fix relies on the GitHub integration to rebuild on push. No app code, env secrets or `.env.local` were committed.
- **Evidence (2026-12-26 12:25-12:28 IST):**
  - GitHub commit status for `ede5677`: `Vercel state=pending` at 12:25:51 -> `state=success` ("Deployment has completed") at 12:26:22 IST.
  - `https://club-t3-gym.vercel.app`: `/` 200 (154,808 B HTML, title "Club T3 GYM — Sector 4, Bokaro | Gym & Fitness Centre"), `/gallery` 200, `/membership` 200, `/checkout` 200, `/trial` 200, `/robots.txt` 200, `/sitemap.xml` 200, `/manifest.webmanifest` 200, `/models/T3_GYM_ArtworkPanel_v01.glb` 200 (353,068 B); `/images/gallery/rising-sun-sentinel.webp` 404.
  - `/api/health`: `{"ok":true,"db":false,"time":"2026-12-26T06:56:43.974Z","paymentsMode":"disabled","meta":{"pixel":false,"capi":false},"supabase":false,"database":false}` — Vercel project has no environment variables set yet, so live DB/admin features stay in their safe disabled/fallback modes.
  - Live SSR checks: no "Integration Test Plan", "Rising Sun Sentinel", "rising-sun-sentinel" or "original_artwork" on `/`, `/gallery`, `/membership`, `/checkout`, `/trial`; `/gallery` has 7 `<figure>` cards.
- **Status:** Implemented and live (2026-12-26). If Vercel later ignores `vercel.json` because of an explicit dashboard override, set Settings -> Build & Development Settings -> Framework Preset = Next.js (Output Directory default, Build Command `npm run build`) and redeploy. Open: Vercel env vars (Supabase/DB/admin/analytics) not yet configured there; a custom domain is not attached.

## D-031 - Instagram icon corrected everywhere (inline glyph replaces the generic Camera icon)
- **Date:** 2026-12-26
- **Context:** Owner sent a footer screenshot and asked "insta ka icon sahi kro re" (fix the Instagram icon), then clarified "sirf wahi ek jagah nhi, har jagah insta ka icon galat he. bohot jagah he" (not just that one place; the Instagram icon is wrong in many places). The footer and contact page used lucide-react's `Camera` icon next to `@clubt3gym.sec4`; `lucide-react@1.96.0` does not export an `Instagram` brand icon (tried: `tsc` error TS2305, runtime export `undefined`), so the generic camera outline was used as a stand-in.
- **Decision:** Add `components/site/InstagramIcon.tsx` - a 24x24, 2px stroke, `currentColor` inline SVG with the standard Instagram glyph (rounded-square outline `rect 20x20 rx5`, circle/lens `path M16 11.37A4...`, flash dot `17.5,6.5`). Use it for **every** Instagram link in the site source (all of them are the shared footer = every page, plus the two spots on `/contact`: the social button and the address-card link):
  - `components/site/SiteFooter.tsx`: removed `Camera` import, now `InstagramIcon` beside `SITE.instagramHandle` (site-wide footer).
  - `app/(site)/contact/page.tsx`: removed `Camera` import, now `InstagramIcon` in the social button row and the handle is rendered via footer + address card.
  - No other Instagram link/icon exists in the app source (searched `app/`, `components/`, `lib/`, `scripts/`, `services/`, `supabase/`, `marketing/`, `tests/` and all tracked image generators). The `Camera` icon in `app/(site)/gallery/page.tsx` is a gallery **category** badge unrelated to Instagram and was left unchanged. `https://www.instagram.com/clubt3gym.sec4/` link/handle unchanged.
- **Evidence:** `npx tsc --noEmit` exit 0; `npx vitest run` 63/63 pass. Commit `fe91b01` pushed; Vercel deployment status for `fe91b01` = success at 12:36:19 IST. Live `https://club-t3-gym.vercel.app` checked at 12:36-12:44 IST on all 16 public routes (`/`, `/join`, `/programs`, `/membership`, `/trainers`, `/gallery`, `/contact`, `/trial`, `/checkout`, `/account`, `/admin`, `/privacy`, `/terms`, `/refunds`, `/payment/success`, `/payment/failed`): HTTP 200, Instagram SVG glyph `M16 11.37A4` present for every `@clubt3gym.sec4` occurrence (footer 1x; `/contact` 2x), zero `lucide-camera` icons next to the handle, zero old Camera icon beside handle. Live Playwright screenshots reviewed: `qa/tmp/live-footer-instagram.png`, `qa/tmp/live-contact-instagram.png` (both show the rounded-square + lens + dot Instagram glyph).
- **Status:** Implemented and live (2026-12-26, commit `fe91b01`).
