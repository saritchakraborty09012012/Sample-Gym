# CLUB T3 GYM — 3D Asset Manifest

Toolchain: installed Blender application **5.3.0** (plan asked 5.3.1 - deviation D-002) driven through the background MCP-compatible socket server (port 9877, `blender/scripts/mcp_bg_server.py`). Render engine: BLENDER_EEVEE with AgX. Last sync: 2026-12-26 (after D-029 sentinel removal).

Naming: `T3_<zone>_<asset>_v01`. All assets are `APPROXIMATE` procedural reconstructions from the supplied gym video and the owner's real building photo (QA reference only), unless noted; `T3_GYM_ArtworkPanel_v01` now carries only the two **owner-supplied** wall-art prints (`refs/owner_art/`, D-026). No paid/third-party models used. CC0 Poly Haven surface maps + OFL fonts (credits in `blender/assets/CREDITS_SHREE_MANSION.md`).

Public copies in `public/models/` are image-trimmed by `scripts/optimize-glb.py` (D-020). Masters live in `blender/exports/`.

## Shipped assets in `public/models/` - 16 GLBs, 16,501,888 bytes (15.74 MB)

| # | Asset ID | Source / licence | GLB (master → public) | Renders (`blender/renders/<id>/`) | QA status (gate: two independent judges ≥ 86, no hard fails) |
|---|---|---|---|---|---|
| 1 | `T3_CITY_ShreeMansion_v01` | Manual procedural night rebuild (D-019); OSM context; CC0 maps | 7.64 → 6.66 MB | 6 views (hero, matched, front, street, side, three_quarter) | **NOT_PASSED / owner-accepted (D-023).** Blind judges: iter_001 57 + 64; iter_006 61 + 60 (`qa/assets/T3_CITY_ShreeMansion_v01/iter_00{1,6}/`). iter_007 script edits are unbuilt WIP. |
| 2 | `T3_ENTRY_StairDoors_v01` | Video frames, manual | 1.91 → 0.91 MB | 4 views | iter_001 blind judgment: NOT_PASSED |
| 3 | `T3_GYM_Shell_v01` | Video frames, manual | 1.73 → 0.76 MB | 4 views | iter_001: NOT_PASSED (judge_01 62) |
| 4 | `T3_GYM_FloorSet_v01` | Video frames, procedural | 1.29 → 0.27 MB | 4 views | iter_001: NOT_PASSED |
| 5 | `T3_GYM_CeilingLights_v01` | Video frames, procedural | 0.24 → 0.24 MB | 4 views | iter_001: NOT_PASSED |
| 6 | `T3_GYM_FansChandelier_v01` | Video frames, procedural | 1.02 → 1.02 MB | 4 views | iter_001: NOT_PASSED |
| 7 | `T3_GYM_TurfLane_v01` | Video frames, procedural | 0.48 → 0.13 MB | 4 views | iter_001: NOT_PASSED (judge_01 54) |
| 8 | `T3_GYM_WallSignage_v01` | Video text wall / logo wall | 0.38 → 0.38 MB | 4 views | iter_001: NOT_PASSED (judge_01 52) |
| 9 | `T3_GYM_Treadmill_v01` | Generic, video context | 0.54 → 0.54 MB | 4 views | iter_001: NOT_PASSED |
| 10 | `T3_GYM_SpinBike_v01` | Video (red body) | 0.68 → 0.68 MB | 4 views | iter_001: NOT_PASSED (judge_01 61) |
| 11 | `T3_GYM_Rower_v01` | Generic, video context | 0.62 → 0.62 MB | 4 views | iter_001: NOT_PASSED |
| 12 | `T3_GYM_BenchDumbbell_v01` | Generic, video context | 0.94 → 0.94 MB | 4 views | iter_001: NOT_PASSED |
| 13 | `T3_GYM_SquatRack_v01` | Video studio zone | 1.17 → 1.17 MB | 4 views | iter_001: NOT_PASSED (judge_01 63) |
| 14 | `T3_GYM_CableMachine_v01` | Generic | 0.71 → 0.71 MB | 4 views | iter_001: NOT_PASSED (1 hard fail) |
| 15 | `T3_GYM_YogaProps_v01` | Generic (APPROXIMATE) | 0.37 → 0.37 MB | 4 views | iter_001: NOT_PASSED (judge_01 44, 2 hard fails) |
| 16 | `T3_GYM_ArtworkPanel_v01` | Back-wall pair: **owner-supplied prints** (D-026, `refs/owner_art/`, 896×1200 each). The entry-wall sentinel panel was removed (D-029). | 0.47 → 0.34 MB | 4 views: owner_wall, owner_wall_angle, owner_warrior, owner_tiger | Rebuilt 2026-12-26 11:41 IST (D-029, sentinel removed) → **UNJUDGED** since rebuild. The iter_001 judgment (NOT_PASSED) was for the earlier version with the entry sentinel panel; its pack is stale. |

QA gate status: **0 passing assets.** Every `iter_001` pack in `qa/assets/*/` is `NOT_PASSED` (status files kept verbatim); only Shree Mansion was re-judged (iter_006, also NOT_PASSED but owner-accepted, D-023). No asset claims a pass.

## Retired (D-024, 2026-12-26)
| Asset ID | Was | Action |
|---|---|---|
| `T3_CITY_BokaroDistrict_v01` | 8.77 MB procedural city massing (OSM 600 m data, ODbL) | Removed from `public/models/` and `blender/exports/`; gallery export `bokaro-district.webp` deleted. `qa/assets/T3_CITY_BokaroDistrict_v01/iter_001` record kept. |
| `T3_CITY_SkyAtmosphere_v01` | 4.60 → 3.66 MB procedural sky / cloud deck | Removed the same way; `golden-hour-sky.webp` deleted. Journey now uses NASA ISS `iss023e029061` night photo (`public/images/journey-night-sky.webp`, see `SOURCES.md`). |

The workspace is now a git repository (initialized 2026-12-26, commit created, push to `https://github.com/saritchakraborty09012012/Sample-Gym.git` attempted); the retired GLBs were never committed (they were removed before the repo was created) and are recoverable only by rebuilding from `blender/scripts/t3_city.py` / `make_sky_assets.py`.

## Textures

- Owner wall-art prints (D-026): `blender/assets/textures/owner_art_warrior.jpg`, `owner_art_tiger.jpg` - byte-identical copies of `refs/owner_art/owner_art_warrior_896x1200.jpg` / `owner_art_tiger_896x1200.jpg`; the only textures embedded in `T3_GYM_ArtworkPanel_v01.glb`.
- Entry-wall sentinel artwork: **removed (D-029)** at the owner's request (it was an invented illustration, not in the walkthrough video). `original_artwork.png` was deleted from `blender/assets/textures/` and `public/textures/`; the gallery webp and `/images/artwork/` exports were deleted; `blender/scripts/make_artwork.py` is kept only as unused retired source. The entry feature wall is now empty; the copyrighted anime mural in the video is not reproduced.
- Mansion textures added in the takeover (in-house, `blender/scripts/make_mansion_textures.py`): `mansion_shop_bay_{a,b,c,d}.jpg` (lit jewellery-showroom scenes) and `mansion_bay_glare.png` (glass reflection overlay).

## Attribution / licences
- OpenStreetMap data: © OpenStreetMap contributors, ODbL — https://www.openstreetmap.org/copyright (attribution kept in project records; still used for address/coordinate checks and the `/contact` map embed).
- NASA / JSC image `iss023e029061` (public domain) — journey night-sky backdrop, see `SOURCES.md`.
- Owner-supplied wall-art prints — supplied by the gym owner for Club T3 GYM's own interior; no licence document on file; shown unmodified.
- Poly Haven CC0 maps (asphalt_04, concrete_pavers_02, painted_metal_shutter, plaster_grey_04) — heavy normal/rough maps downscaled to 512 px in `blender/assets/textures/`, originals re-fetchable with `blender/scripts/fetch_cc0_assets.mjs`.
- Fonts: Saira Condensed, Manrope, Playfair Display, Great Vibes (OFL).
- No Google Maps 3D tiles, Street View imagery or restricted data used. No copyrighted character or real person reproduced.
