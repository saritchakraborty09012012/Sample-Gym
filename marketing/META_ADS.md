# Club T3 GYM — Meta Ads Campaign Kit (Sector 4 Branch, Bokaro)

**Status: DRAFT ONLY — NOT PUBLISHED.** Nothing in this file has been uploaded, launched or paid for.
Meta Pixel / Conversions API are disabled in the codebase until real IDs are configured and tested
(`NEXT_PUBLIC_META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN` in `.env.local`; see `HANDOVER.md`).

**Implemented tracking (code, ready for the IDs above):** the website fires the Pixel events
consent-gated only, and the server sends matching Conversions API events:
`PageView` (Pixel init), `ViewContent` (per client-side route, `components/site/ViewContentTracker.tsx`),
`Lead` (`/join` + enquiry forms via `/api/leads`), `Schedule` (trial via `/api/trials`),
`InitiateCheckout` + `Purchase` (checkout flow + `/api/checkout`, `/api/payments/verify`, `/api/payments/webhook`).
Dedupe is by `event_id` (same id for Pixel + CAPI). No health/body terms in event names or URLs; the
"19 Founding Members" offer is TERMS_PENDING and must not be advertised (see policy guardrails).

---

## 1. Blank fields to be provided by the owner before launch

| Field | Value |
|---|---|
| Meta Business Portfolio / Ad account ID | _BLANK_ |
| Facebook Page (used as ad identity) | _BLANK_ (Instagram `@clubt3gym.sec4` is verified public; link it if owner approves) |
| Pixel ID | _BLANK_ |
| Conversions API access token + dataset ID | _BLANK_ |
| Payment method on ad account | _BLANK_ |
| Daily budget approved | _BLANK_ (proposal below: ₹300–500/day × 7 days) |
| Offer/terms to mention (if any) | _BLANK_ — the "19 Founding Members" offer is **TERMS_PENDING** and must NOT be advertised (F-17) |
| Landing page to use | `https://<domain>/join?utm_source=meta&utm_medium=paid_social&utm_campaign=sector4_launch` |

## 2. Campaign structure

| Setting | Recommendation |
|---|---|
| Objective | **Leads** (instant form or website form on `/join`) |
| Placements | Advantage+ placements (Instagram + Facebook feeds, stories, reels) — turn off Audience Network if junk leads appear |
| Location | Pin drop on Shree Mansion, Plot A/17, City Centre, Sector 4, Bokaro (23.6683, 86.1423) — radius **8–10 km** (check the minimum Ads Manager enforces for this account; drop to 5–6 km if delivery is thin) |
| Age / gender | 18+ only. Keep gender broad. |
| Detailed targeting | **Broad** — no interest stacking. Meta's delivery finds likely responders; do not claim it reaches "only gym customers". |
| Placements-safe aspect | 9:16 (Stories/Reels), 4:5 (Feed), 1:1 (Feed/Explore) |
| Conversion events | `Lead` (primary), `ViewContent`, `Schedule` (trial), `InitiateCheckout`, `Purchase` (webhook only). Same `event_id` for Pixel + CAPI dedupe; consent required before firing. No health/body terms in event names or URLs. |
| Schedule | 7-day test, then review cost per lead and lead quality. Pause creatives with cost per qualified lead above target. |

**Budget proposal (adjustable):** ₹300–500/day × 7 days = ₹2,100–3,500 total for the test. Split
₹250–300/day to the best-performing broad lead ad and ₹100–200/day to the retargeting ad set once
the pixel has ≥ 100 site visitors / video viewers.

## 3. Audiences

1. **Broad local (main):** location as above, 18+, broad, Advantage+ audience on.
2. **Retargeting (open later):** people who viewed `/join` or watched ≥ 25% of the fly-in video
   (requires the Pixel to be live & consented). Do not use health-interest audiences or uploaded
   customer lists of a health nature.

## 4. Landing page (`/join`)

Already built to PLAN §12: fast (no 3D journey on first paint, pre-rendered poster/clip), headline,
no offer (hidden until terms confirmed), 3-field form (name, phone, goal optional), WhatsApp button
(`+91 86034 26251` — number verified F-07; WhatsApp availability owner-confirmable F-08), gym photos,
location, hours (Mon–Sat 06:00–21:30, Sun closed — F-09), FAQ, consent checkbox, and a link to
"Take the 3D tour". UTM parameters are captured with the lead for source attribution.

## 5. Creative matrix — 3 hooks × 2 formats

Assets available in the project: real video footage stills, 3D renders of the gym interior and the
night Shree Mansion exterior (`blender/renders/`, `public/images/gallery/`). **Do not use the
internal reference photos in `refs/building/real/`** in any ad.

| # | Hook (script / on-screen text) | Format A — 9:16 Reel (6–10 s, fast cuts) | Format B — 4:5 still carousel / single image |
|---|---|---|---|
| H1 | **"Sector 4 mein naya gym — Club T3 GYM, 2nd Floor, Shree Mansion, City Centre."** | 0–2 s night building shot w/ glowing sign → 2–6 s quick cuts: turf lane, strength floor, cardio row, studio → end card: "Enquire for a trial" + WhatsApp button + `/join`. | Night-exterior hero render as cover, carousel 2–4: strength zone, cardio zone, studio, reception; last card: address, hours, "Enquire on WhatsApp". |
| H2 | **"Strength, cardio, functional training — sab ek hi floor par."** | Open on weights then spin bikes then cable station; text overlay lists the three verified programme categories (F-13). | 3-tile collage: strength / cardio / functional; caption with hours & how to enquire. |
| H3 | **"Kisna Jewellers ke upar, 2nd floor — lift se seedha gym."** | Walk-in view from street → stair doors → interior reveal. | Photo of the entrance/stair doors with address overlay. |

**Caption template (English, policy-safe):**
> Club T3 GYM | Sector 4 Branch — 2nd Floor, Shree Mansion (above Kisna Jewellers), City Centre, Bokaro.
> Strength training · cardio · functional training. Mon–Sat, 6 AM–9:30 PM.
> Enquire about a trial on WhatsApp or through the link.

**Hinglish variant (allowed by the plan's example):**
> Sector 4, City Centre mein naya premium gym — Club T3 GYM, 2nd Floor, Shree Mansion, Kisna Jewellers ke upar.
> Strength, cardio, functional training. Trial ke liye enquire karein.

## 6. Policy guardrails (strict — health & wellness category)

- ❌ Never imply the viewer's body, weight or health ("Are you overweight?", "Lose belly fat").
- ❌ No before/after imagery, no guaranteed results, no "transformation" claims, no medical claims.
- ❌ No fake scarcity, countdown or "only X seats left".
- ❌ No unverified testimonials, ratings, trainers or prices; no founding-offer wording (TERMS_PENDING).
- ❌ No copyrighted music / third-party logos / real people's faces without consent.
- ✅ Only verified facts: name, address, landmark, phone, hours (F-01–F-09), programme categories (F-13).
- ✅ 18+ targeting; lead form asks name, phone, goal (optional) and consent only. No body data.
- ✅ If Meta restricts lower-funnel health events, optimise for `Lead` or use Instant Forms.

## 7. Launch checklist (after owner fills blanks)

1. Add Pixel ID + CAPI token to `.env.local` (never commit), rebuild, verify events in Test Events.
2. Confirm lead notifications work (form → Supabase → gym alert / WhatsApp link).
3. Upload creatives from `marketing/creatives/` (export from the 3D renders/video stills per matrix).
4. Publish paused campaign with ₹300–500/day cap; review at 48 h and day 7.
