# Hero Building (Shree Mansion) — Research Observations

Date: 2026-12-25. Research via connected Chrome (browse MCP).

## What was observed
1. **Google Maps place listing** — pin at 23.6683294, 86.1423326, on the south side of the City Center block near Mahatma Gandhi Marg / Nukkad Rd area. Nearby labels visible on Google Maps: Martand Gym, Domino's Pizza Sec-4, Mansarovar Sweets, Nukkad Rd, Street Number 7/8/9/10/11, BSNL Campus, Anjan Garages, Gandhi Chowk. (Map data ©2026 Google — observed as context only; NOT extracted. City geometry uses OpenStreetMap + procedural data.)
2. **Google Maps user photo thumbnail (Oct 2026) of exterior at night** — observed via real browser, NOT saved/copied. Content:
   - Mid-rise commercial block on a main road, approx. 4 levels above ground retail. Beige/tan upper façade with a grid of rectangular windows and vertical piers; parapet with railing/water tanks silhouetted.
   - Ground floor: bright white-illuminated jewellery showroom (Kisna) with large display windows and vertical piers.
   - First floor: glazed frontage with red signboard (neutralise in model; do not reproduce third-party branding).
   - Second floor: dark charcoal/black cladding band with illuminated "CLUB T3 GYM" sign (white CLUB, yellow T3 + white GYM) and cool blue glow; likely the gym's 2nd-floor frontage.
   - Street level: parked two-wheelers/cars, small trees/shop glare.
3. **Gym interior photos** (observed context): wood laminate studio zone with starburst spoke chandelier; glass/mirror partitions with black and orange frames; slatted-wood reception counter; polished wood floor; black ceiling; cable crossover/functional trainer; red spin bikes; treadmills; wall art.

## Confirmed building use (Google Maps listings text, 2026-12-25, real Chrome via browse)
Observed listing titles/categories/addresses only — no listing photos saved, no pixels copied or traced:

| Floor (as listed) | Listing observed | Category | Address line shown | Source |
|---|---|---|---|---|
| Ground | **Kisna Diamond & Gold Jewellery – Bokaro, Jharkhand** (4.9, 116 reviews, closes 8:30 PM) | Jewelry store | Shree Mansion, Plot no. A/17 | Google Maps listing text |
| Above Kisna / upper | **IPEC EDUSERV PVT. LTD** (4.2, 174 reviews, closes 8 PM) | Education center | city centre, A-17 | Google Maps listing text |
| Above Kisna | **IPEM- FORUM FOR NEET (UG)** (4.7, 69 reviews, closes 8 PM) | Coaching center | head office, A-17, above kisna jewellers | Google Maps listing text |
| 2nd Floor | **Club T3 GYM \| Sector 4 Branch** (5.0, 19 reviews, closes 9:30 PM) | Gym | 2nd Floor, Shree Mansion, Plot no. A/17, 5th Floor..., 086034 26251 | Google Maps listing text |

Nearby listings seen in the same Maps session (context only, not reproduced in the model): Sri Ram Enterprises (mobile shop), Shree Vastu Home Designs (First Floor), Yamaha Showroom / Shyama Motors.

**Conclusion:** Shree Mansion (Plot A/17, City Centre, Sector 4) is a single mixed-use commercial building — jewellery showroom at ground, education/coaching offices on upper floors above Kisna, and Club T3 GYM on the 2nd floor. The model therefore shows: ground showroom glazing (neutral, lit warm), 1st-floor office/education glazing with an oxblood **neutral** sign band and three neutral lightboxes, 2nd-floor charcoal gym frontage with the Club T3 GYM brand (own brand), and generic beige upper-floor window grids (3rd/4th) with AC units, parapet and tanks. Third-party tenant names and logos (Kisna, IPEC, IPEM) are **not** reproduced anywhere in the model, textures or site text beyond factual location context ("above Kisna Jewellers" is the gym's own verified landmark line).

## Modelling plan (APPROXIMATE — manual reconstruction, no traced/cached imagery)
- Overall: ~18 m wide × ~12 m deep × ~15.5 m tall (G+4), beige stucco upper floors, 3×5 window grid upper levels, ground-floor showroom glazing (neutral warm white light, no third-party names), first-floor glazing with neutral red/oxblood sign band (no third-party names), second-floor charcoal cladding with **Club T3 GYM** illuminated sign and blue edge glow, floors 3–4 with windows + parapet railing + rooftop tanks.
- Entrance: recessed stair shaft at right-centre leading from street to 2nd floor; neutral "2nd Floor — T3 GYM" wayfinding (client's own brand) only.
- Rear/upper floors on unseen sides are plausible procedural massing, marked APPROXIMATE.
- Missing: measured dimensions, street photos from multiple angles, actual stair geometry, rear elevation. Filed in `BLANK_FIELDS.md`.

## Built asset mapping
- `T3_CITY_ShreeMansion_v01.glb` — rebuilt G+4 mixed-use Shree Mansion (this plan). Renders in `blender/renders/T3_CITY_ShreeMansion_v01/`, contact sheet `qa/contact_sheets/T3_CITY_ShreeMansion_v01.jpg`.
- `T3_ENTRY_StairDoors_v01.glb` — interior stairwell flight + glass double doors + Club T3 sign (APPROXIMATE; no verified stair photo).
