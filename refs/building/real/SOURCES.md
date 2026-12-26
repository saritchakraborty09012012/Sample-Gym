# Real reference photos — provenance & usage rules

Folder: `refs/building/real/` (internal research / parity-QA reference ONLY).

Captured: 2026-12-25 via Playwright/Chrome (isolated profile, `refs/building/capture_refs.mjs`, `refs/building/capture_ext.mjs`)
from public Google Maps place photo galleries for the building / its tenants.

| File | What it is | Source | Use |
|---|---|---|---|
| `clubt3_ext_02.png` | Owner-gallery night street photo of the Shree Mansion façade (1179×2556) – primary parity target: full facade bottom→top + street | Google Maps place gallery (public user photo), captured via CDP screenshot to disk for offline QA | Parity reference only |
| `clubt3_ext_01.jpg`, `clubt3_ext_photo.png`, `clubt3_last_cdp.png` | Other gallery frames of the same block at night | same | Parity reference only |
| `kisna_01..03.jpg`, `ipec_gallery.png`, `kisna_gallery.png`, `clut3_gallery*.png` | Tenant gallery screenshots (signage legibility observation) | same | Signage research only |
| `_analysis_*.png`, `_clubt3_ext_thumb_zoom.png`, `_ext_*_zoom.png` | In-house crops/brightened analysis of `clubt3_ext_02.png` made with Pillow | derived | QA only |

## Rules (apply to all files above)

1. **Never shipped**: nothing in this folder is copied into `public/`, `app/`, `components/` or the built site.
2. **Never pixel-copied / traced**: textures in `blender/assets/textures/mansion_*` are generated procedurally with
   Pillow (`blender/scripts/make_mansion_textures.py`) or are CC0 Poly Haven maps; geometry is rebuilt from
   measurements estimated by eye (px/m ≈ 130) and is marked APPROXIMATE in `ASSET_MANIFEST.md`.
3. **No real people/faces, no real vehicle plates, no third-party logos/emblems** are reproduced. The car in the
   scene uses placeholder plate `JH 09 CT 0001`. Tenant names on the building are typographic recreations
   requested by the owner (D-018) — not the real logos.
4. **Research-only use**; not redistributed, not part of marketing exports.
