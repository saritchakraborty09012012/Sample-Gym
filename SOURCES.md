# CLUB T3 GYM — Sources, licences & provenance

Project: commercial website for **Club T3 GYM — Sector 4 Branch, Shree Mansion, City Centre, Sector 4, Bokaro Steel City** (NoirDemons / NDE).
Scope: every third-party or external input that informed shipped site files, 3D assets, textures or copy. Nothing here grants rights beyond the stated licence; items marked "not shipped" must never be copied into `public/`.

## 1. Shipped imagery & media

| Shipped file | What it is | Source | Licence / credit | Changes made |
|---|---|---|---|---|
| `public/images/journey-night-sky.webp` (2400x1350, 299,718 bytes) | Night view from the ISS: city lights under a moonlit cloud deck (top-of-frame moon reflection on clouds) | NASA Image Library, image **`iss023e029061`** ("Earth Observations taken by the Expedition 23 Crew", 28-04-2010). Original: `https://images-assets.nasa.gov/image/iss023e029061/iss023e029061~orig.jpg` (4256x2913) found through `https://images-api.nasa.gov/search?q=city%20lights%20clouds%20night` | NASA / Johnson Space Center. NASA imagery is generally not copyrighted and is public domain (NASA media usage guidelines). Credit: **NASA / JSC**. | Cropped bottom caption strip + top border: box (0, 439, 4256, 2833); resized to 2400x1350 (LANCZOS); mild Brightness 1.06 / Contrast 1.04 / Color 1.04; WebP quality 82. No compositing, no AI generation. |
| `public/images/journey-poster.webp` (1600x1000, 141,782 bytes) | Static journey poster / loading backdrop | Derived from `journey-night-sky.webp` by `scripts/make-site-images.py` | Same as above (NASA / JSC, public domain) | Cover-cropped 16:10, resized to 1600x1000, WebP q84 |
| `public/images/join-poster.webp`, `public/images/og-cover.jpg` | Join-page hero poster and OG cover | Derived from the in-house `T3_CITY_ShreeMansion_v01` iter_006 `hero` render via `scripts/make-site-images.py` | In-house render (APPROXIMATE reconstruction) | Cover crop + baked brand text / dark gradient |
| `public/images/gallery/*.webp` | Gallery renders, brand lockup, two owner-video stills | In-house Blender renders (`T3_GYM_*`, `T3_ENTRY_*`, `T3_CITY_ShreeMansion_v01`); Pillow brand lockup; owner-supplied walkthrough video stills `refs/gym_video/selected/03_entry_turf_lighting_f0256.jpg` and `08_studio_woodfloor_chandelier_mirror_f0721.jpg` | In-house (APPROXIMATE renders); owner-supplied video stills contain no people | Cover-cropped/resized WebP. The invented `rising-sun-sentinel.webp` artwork was deleted (D-029) |
| `public/models/*.glb` (16 files, 15.74 MB) | 3D assets: `T3_CITY_ShreeMansion_v01` + `T3_ENTRY_StairDoors_v01` + 14 `T3_GYM_*` assets. `T3_GYM_ArtworkPanel_v01.glb` embeds only the two owner-supplied wall-art prints (D-026); the invented entry sentinel panel was removed (D-029). | In-house Blender 5.3.0 procedural models (`blender/scripts/*.py`); owner-supplied prints in `refs/owner_art/` (see §2); details in `ASSET_MANIFEST.md`, `blender/assets/CREDITS_SHREE_MANSION.md` | In-house work, except the two embedded owner wall-art prints (supplied by the gym owner for their own gym; no licence document on file). Embedded textures are in-house Pillow-generated sign textures, owner-supplied prints, or CC0 Poly Haven derivatives. Fonts used inside generated sign textures are OFL (see §4). | Public copies image-trimmed by `scripts/optimize-glb.py` (D-020) |
| ~~`public/images/artwork/rising-sun-sentinel.jpg`~~ | Retired (D-029): invented wall artwork that was not in the walkthrough video; the entry-wall sentinel panel, gallery webp and `/images/artwork/` exports were removed | - | - | - |
| `blender/assets/textures/owner_art_warrior.jpg`, `owner_art_tiger.jpg` (embedded in `T3_GYM_ArtworkPanel_v01.glb`; not served as standalone files) | Two owner-supplied gym wall-art prints: ink warrior raising a sledgehammer before a red sun; roaring tiger holding dumbbells before a red sun | Supplied by the gym owner as chat attachments in the exported session (recovered as `refs/owner_art/owner_art_warrior_896x1200.jpg`, 179,229 B and `owner_art_tiger_896x1200.jpg`, 241,299 B, 896×1200) — origin/artist of the original illustrations is not documented | Owner-supplied for Club T3 GYM's own interior; ownership/licence rests with the owner. Not generated or altered by this project. | None — byte-identical copies, embedded as-is in the framed back-wall prints (D-026) |

**Important:** the NASA night-sky photo is a real ISS view and is **not** a photograph of Bokaro. It is used only as the evocative "night flight above the clouds" scroll backdrop before the 3D Shree Mansion street scene fades in. Site copy describes the feeling ("night flight above the clouds", "lights of Bokaro Steel City") and does not claim the photo depicts Bokaro. The 3D city (`T3_CITY_BokaroDistrict_v01`) was retired on 2026-12-26 (D-024); its source data was OpenStreetMap (see §2).

## 2. Data & research sources (not shipped as files)

| Source | Used for | Licence / terms | Notes |
|---|---|---|---|
| OpenStreetMap (ODbL 1.0) | Context road/land-use data for the retired `T3_CITY_BokaroDistrict_v01` massing and address/coordinate checks | © OpenStreetMap contributors — https://www.openstreetmap.org/copyright | Attribution "© OpenStreetMap contributors" is kept in project records; OSM was the data source of the retired city asset (D-024). OSM iframe embed on `/contact` is attributed in the UI. |
| Google Maps place listing text (observed via Chrome) | Factual checks: names/categories/floor use of tenants (Kisna, IPEC, Club T3 GYM) recorded in `FACTS.md` / `refs/building/OBSERVATIONS.md` | Listing text observed only; not scraped, not shipped | No Google 3D tiles, Street View imagery, ratings count or photos were extracted for the model. Site uses an OpenStreetMap iframe embed + Google Maps search links only. |
| Public Google Maps place-gallery photos | Parity reference for the Shree Mansion night rebuild and signage research | Public user photos; research/QA only, never shipped | Saved under `refs/building/real/` — see `refs/building/real/SOURCES.md` for the file table and rules (never shipped, never pixel-copied/traced). |
| Owner-supplied video `Video-2091.mp4` / `gym_walkthrough_original.mp4` | Interior reference (frames extracted under `refs/gym_video/`); two selected stills shown in the public gallery | Owner-supplied; no identifiable people in the two selected stills | Original copied unmodified to `refs/source_videos/`. No copyrighted mural, real faces or inauguration decor reproduced (D-005). |
| Second attached video `Video-17866.mp4` (CONCEPT Studio promo) | Identified only; informed the idea of a night-flight-over-clouds intro (city massing reference); **not used** for data/tools | — | Add-on not installed, no data extracted (D-004). |
| Owner's real night photo `refs/building/real/clubt3_ext_02.png` | Reference for the Shree Mansion night rebuild and parity judging | Reference/QA only; never shipped; never pixel-copied | See `refs/building/real/SOURCES.md`. Tenant names on the model are owner-approved typographic approximations (D-018). |
| Owner-supplied wall-art images `refs/owner_art/owner_art_warrior_896x1200.jpg`, `refs/owner_art/owner_art_tiger_896x1200.jpg` | Two framed prints in the 3D gym interior (back wall, D-026); embedded in `T3_GYM_ArtworkPanel_v01.glb` | Owner-supplied for the gym; origin/artist not documented; ownership rests with the owner | Recovered from the owner's attachments in the exported session; the walkthrough video does not clearly show where these two prints hang, so their in-model placement is a design choice, not a verified match (D-026). |

## 3. CC0 texture sources

Poly Haven (https://polyhaven.com, CC0 1.0 Universal), downloaded 1k maps and (for heavy maps) downscaled to 512 px inside `blender/assets/textures/`:
- `asphalt_04`, `concrete_pavers_02`, `painted_metal_shutter`, `plaster_grey_04` (diffuse / normal / roughness)
- `concrete_wall_008`, `rectangular_paving`, HDRI `satara_night_2k.hdr` (downloaded for potential reflections; not used as visible background)

Night-tinted derivatives (`mansion_road_diffuse.jpg`, `mansion_pavement_diffuse.jpg`, `mansion_shutter_navy.jpg`, `mansion_plaster_neutral.jpg`, stuccos) are generated in-house by `blender/scripts/make_mansion_textures.py`.

## 4. Fonts

- Web: `@fontsource/saira-condensed` (Saira Condensed) and `@fontsource-variable/manrope` (Manrope) — SIL Open Font License 1.1, bundled by npm at build time.
- Blender texture generation only: Playfair Display, Great Vibes, Saira Condensed, Manrope (all OFL) used inside generated sign/bay artwork (`blender/scripts/make_mansion_textures.py`).

## 5. In-house tools & original work

All Blender geometry scripts (`blender/scripts/t3_*.py`, `t3_mansion*.py`), texture generators (`make_mansion_textures.py`, `make_sky_assets.py` — retired sky), the Next.js 16 application in `app/`, `components/`, `lib/`, API routes, tests and QA tooling were authored for this project. No paid or third-party 3D model packs were used.

_Last updated: 2026-12-26._
