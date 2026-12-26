# Owner-supplied wall-art originals

These are the two images the gym owner attached in the earlier session ("these 2 original images on the walls of the interior of the gym i hope you added wherever they are supposed to be as shown in the video"). They were recovered from the exported session's message attachments.

| File | Size | What it shows |
|---|---|---|
| `owner_art_warrior_896x1200.jpg` | 896×1200, 179,229 bytes | Ink-style muscular warrior raising a sledgehammer before a red sun |
| `owner_art_tiger_896x1200.jpg` | 896×1200, 241,299 bytes | Roaring tiger holding dumbbells before a red sun |

Used as framed portrait prints in the 3D gym interior (back wall, above the grey wainscot, left of TRAIN / TRANSFORM / THRIVE) — see D-026 in `DECISIONS.md`. Byte-identical copies are embedded via `blender/assets/textures/owner_art_warrior.jpg` and `owner_art_tiger.jpg`.

Notes:
- Supplied by the owner for their own gym; artist/origin is not documented. Ownership rests with the owner.
- The walkthrough video only clearly shows the copyrighted anime mural in the anteroom; it does not clearly show these two prints, so the in-model position is our choice, not a verified match.
- To move the prints, edit `build_owner_wall_art()` in `blender/scripts/t3_env.py` and rebuild (`python blender/scripts/mcp_client.py exec blender/scripts/art_artwork.py 900`), then `python scripts/optimize-glb.py public/models/T3_GYM_ArtworkPanel_v01.glb`.
