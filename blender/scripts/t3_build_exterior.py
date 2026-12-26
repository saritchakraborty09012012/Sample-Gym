"""Build + render for exterior/atmosphere assets (run via _runner.py, RUN_KIND='exterior')."""
import os, time, json, shutil, math
import bpy
import t3lib
from t3lib import (STATE, reset, std_mats, join_group, export_glb, save_blend, asset_stats, render_views,
                   write_metrics, box, mat, EXPORTS, PUBLIC_MODELS, RENDERS, ROOT, setup_world, add_area,
                   add_point, add_spot, add_sun, plane)
import t3_exterior
from t3_exterior import build_stair_doors, build_sky_deck
from t3_mansion import build_shree_mansion  # night-photoreal rebuild (t3_mansion_facade / street / util)
from t3_city import build_bokaro_city_fast as build_bokaro_city  # fast one-mesh-per-material district builder


def _add_bloom(threshold=0.85, strength=0.55, size=0.55):
    """Blender 5.3 compositor glare (bloom) via the new scene.compositing_node_group API."""
    scene = bpy.context.scene
    try:
        ng = bpy.data.node_groups.new("T3_NightBloom", "CompositorNodeTree")
        ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        rl = ng.nodes.new("CompositorNodeRLayers")
        gl = ng.nodes.new("CompositorNodeGlare")
        out = ng.nodes.new("NodeGroupOutput")
        chosen = None
        for t in ("Bloom", "Fog Glow", "FOG_GLOW", "BLOOM"):
            try:
                gl.inputs["Type"].default_value = t
                chosen = t
                break
            except Exception:
                continue
        if chosen is None:
            print("T3 bloom: no supported glare type")
            return False
        for q in ("High", "HIGH", "Medium"):
            try:
                gl.inputs["Quality"].default_value = q
                break
            except Exception:
                pass
        gl.inputs["Threshold"].default_value = threshold
        gl.inputs["Strength"].default_value = strength
        gl.inputs["Size"].default_value = size
        ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
        ng.links.new(gl.outputs["Image"], out.inputs[0])
        scene.compositing_node_group = ng
        scene.render.use_compositing = True
        print("T3 bloom enabled via", chosen)
        return True
    except Exception as e:
        print("T3 bloom setup skipped:", e)
        return False


def _finalize(asset_id, name, parts, views, stage_fn, res=(960, 720), samples=26, extra=None):
    t0 = time.time()
    grp = join_group(name, parts, export=True, asset_id=asset_id)
    glb = os.path.join(EXPORTS, asset_id + ".glb")
    size = export_glb(glb)
    pub = os.path.join(PUBLIC_MODELS, asset_id + ".glb")
    os.makedirs(PUBLIC_MODELS, exist_ok=True)
    shutil.copyfile(glb, pub)
    stats = asset_stats()
    blend = save_blend(asset_id)
    stage_fn()
    files = render_views(views, os.path.join(RENDERS, asset_id), res=res, samples=samples)
    info = {
        "asset_id": asset_id,
        "approximate": True,
        "blender_version": bpy.app.version_string,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "glb": os.path.relpath(glb, ROOT).replace("\\", "/"),
        "public_glb": os.path.relpath(pub, ROOT).replace("\\", "/"),
        "glb_bytes": size,
        "blend": os.path.relpath(blend, ROOT).replace("\\", "/"),
        "stats": stats,
        "renders": [{"view": f["view"], "path": os.path.relpath(f["path"], ROOT).replace("\\", "/"), "seconds": f["seconds"]} for f in files],
        "total_seconds": round(time.time() - t0, 2),
    }
    if extra:
        info.update(extra)
    write_metrics(asset_id, info)
    return info


def build(key):
    if key == "entry_stair":
        asset = "T3_ENTRY_StairDoors_v01"
        reset(asset); m = std_mats()
        parts = build_stair_doors(m)
        views = [
            {"name": "matched", "loc": (0.35, -1.35, -0.72), "target": (0.0, 2.78, 1.15), "lens": 23},
            {"name": "front", "loc": (0.02, -5.45, -2.45), "target": (0.0, 1.6, 0.25), "lens": 19},
            {"name": "side", "loc": (1.28, 1.40, 1.48), "target": (-0.18, 2.78, 1.40), "lens": 25},
            {"name": "three_quarter", "loc": (-0.95, -2.35, -0.62), "target": (0.28, 2.65, 1.12), "lens": 20},
        ]
        def stage():
            setup_world("#07090E", 0.26)
            # warm light through doors (gym interior beyond)
            plane("STAGE_DoorGlow", 2.4, 2.7, (0, 3.55, 1.35), mat("T3_DoorSpill", "#FFE0B8", emission="#FFD6A0", emission_strength=1.5), rot=(math.radians(90), 0, 0))
            add_area("ST_DoorSpillLight", (0, 3.15, 1.8), (0, 0.5, 1.0), power=130, size=2.0, color="#FFE0B8", shadow=False)
            add_point("ST_Lobby_1", (0, -4.6, -1.2), power=90, color="#FFDFB8", radius=0.3)
            add_point("ST_Lobby_2", (0, -2.1, 0.4), power=85, color="#FFDFB8", radius=0.3)
            add_point("ST_Lobby_3", (0, 1.5, 2.2), power=110, color="#FFE2C0", radius=0.35)
            add_area("ST_VoltRailGlow", (-1.45, -1.0, -0.8), (-0.2, 1.5, 1.0), power=90, size=3.0, color="#D8FF66", shadow=False)
            add_area("ST_SignWash", (0, 1.2, 2.9), (0, 2.8, 3.0), power=80, size=1.8, color="#FFF2DE", shadow=False)
            add_area("ST_Fill", (1.3, -0.6, 2.5), (0, 0.0, 0.4), power=85, size=4.0, color="#C7D9F5", shadow=False)
        return _finalize(asset, "T3_StairDoors", parts, views, stage, samples=28,
                         extra={"no_reference_photo": True, "based_on": "verified 2nd-floor address + Club T3 logo/entry reference"})

    if key == "shree_mansion":
        asset = "T3_CITY_ShreeMansion_v01"
        reset(asset); m = std_mats()
        parts = build_shree_mansion(m)
        p_parapet = 16.8
        views = [
            # hero 16:9 night street portrait of the whole block incl. car + scooters + road strip (journey + website)
            {"name": "hero", "loc": (0.75, -17.0, 1.65), "target": (0.5, 0.0, 6.3), "lens": 20, "res": (1280, 720)},
            # 'matched': low portrait frame mirroring the owner's real night photo (for parity QA)
            {"name": "matched", "loc": (-1.5, -15.6, 1.30), "target": (-0.2, 0.0, 4.0), "lens": 20.5, "res": (720, 1280)},
            {"name": "front", "loc": (0.4, -21.0, 2.7), "target": (0.4, 0.0, 7.3), "lens": 22, "res": (1024, 640)},
            {"name": "street", "loc": (1.4, -10.5, 1.55), "target": (0.2, 0.0, 4.3), "lens": 21, "res": (1024, 640)},
            {"name": "side", "loc": (-14.6, -13.2, 3.4), "target": (0.4, 1.0, 7.4), "lens": 24},
            {"name": "three_quarter", "loc": (13.8, -14.0, 3.1), "target": (1.1, 1.2, 7.2), "lens": 24},
        ]

        def stage():
            # ── night world: deep blue-black sky, faint cool moon, controlled practical pools ──
            setup_world("#070b14", 0.10)
            add_sun("ST_Moon", (0.42, 0.58, -0.70), power=0.10, color="#8ea6dc", angle=6.0)
            add_area("ST_NightSkyFill", (2, -24, 19), (0, 0, 8.5), power=260, size=26, color="#6d86c2", shadow=False)
            add_area("ST_FrontCoolFill", (0, -12.5, 7), (0, 0, 9.0), power=90, size=10, color="#8ea6da", shadow=False)
            # upper storeys: dedicated facade wash so chajja, upper wall, window frames, parapet + tanks read
            add_area("ST_UpperWash", (0.0, -8.5, 14.2), (0.0, 1.2, 13.4), power=900, size=14, size_y=4.5, color="#b9c6e6", shadow=False)
            add_area("ST_UpperWashTop", (-2.0, -6.0, 18.6), (0.0, 1.6, 15.9), power=420, size=12, color="#a9b8dc", shadow=False)
            add_area("ST_ParapetRim", (5.5, -4.5, 18.0), (0.0, 2.6, 16.6), power=240, size=9, color="#8fa4d4", shadow=False)
            add_area("ST_ChajjaWash", (0.0, -3.2, 10.4), (0.0, 0.0, 12.25), power=170, size=12, size_y=0.8, color="#ffe9cc", shadow=False)
            # showroom warm light spilling over the pavement, scooters and road
            for i, x in enumerate((-5.6, -1.8, 2.0, 4.35)):
                add_area(f"ST_ShopSpill_{i}", (x, -1.9, 1.78), (x, -5.6, 0.0), power=100, size=3.1, color="#FFDDB0")
            add_area("ST_ShopSpill_Lobby", (6.4, -1.6, 2.0), (6.7, -4.4, 0.1), power=48, size=2.0, color="#FFE2BE")
            # fascia blue bounce, sign box glow, gym window row cool spill, IPEC muted red bounce
            add_area("ST_FasciaBlueSpill", (0.6, -2.6, 4.0), (0.7, -0.4, 4.15), power=24, size=8.5, color="#5f82e0", shadow=False)
            add_point("ST_SignGlow", (0.62, -1.85, 5.75), power=26, color="#FFF0C8", radius=0.9)
            add_area("ST_SignWashDown", (0.62, -1.8, 5.45), (1.6, -1.9, 1.9), power=16, size=3.2, color="#EAF0FF", shadow=False)
            add_point("ST_GymSpill_L", (-3.2, -1.9, 7.42), power=38, color="#9FBDFF", radius=0.9)
            add_point("ST_GymSpill_R", (3.0, -1.9, 7.42), power=38, color="#9FBDFF", radius=0.9)
            add_point("ST_IpecBounce", (0.2, -1.7, 8.85), power=6, color="#FF8C78", radius=0.8)
            # left hoarding block + shop
            add_area("ST_HoardingWash", (-10.85, -3.0, 6.6), (-10.85, 0.0, 5.75), power=70, size=3.0, size_y=3.6, color="#FFE6C2", shadow=False)
            add_point("ST_HoardingLampL", (-11.72, -1.3, 7.3), power=13, color="#FFE0B0", radius=0.4)
            add_point("ST_HoardingLampR", (-9.98, -1.3, 7.3), power=13, color="#FFE0B0", radius=0.4)
            add_point("ST_LeftShopWarm", (-15.3, -1.6, 1.7), power=28, color="#FFD9A6", radius=0.6)
            # right shops + lane lamp + scaffold work light
            add_point("ST_RightShop1", (11.2, -1.5, 1.85), power=44, color="#FFD9A6", radius=0.6)
            add_point("ST_RightShop2", (14.0, -1.4, 1.95), power=20, color="#FFC890", radius=0.5)
            add_point("ST_LaneLamp", (8.82, 3.0, 3.35), power=13, color="#FFD9A6", radius=0.25)
            add_point("ST_ScafWork", (12.55, -1.25, 6.05), power=26, color="#FFDCAE", radius=0.3)
            # street lamp pools (left lamp moved to x=-12.6 -> head ~(-10.94,-4.16,6.68); right head ~(7.39,-4.16,6.68))
            add_spot("ST_StreetLampL", (-10.94, -4.16, 6.68), (-9.4, -9.2, 0.0), power=300, color="#FFD7A2", size=74, blend=0.64)
            add_spot("ST_StreetLampR", (7.39, -4.16, 6.68), (6.0, -9.6, 0.0), power=300, color="#FFD7A2", size=72, blend=0.64)
            add_point("ST_StreetLampGlowL", (-10.94, -4.2, 6.6), power=10, color="#FFDCAE", radius=0.3)
            add_point("ST_StreetLampGlowR", (7.39, -4.2, 6.6), power=10, color="#FFDCAE", radius=0.3)
            # road foreground fill + warm pools under the building spill
            add_area("ST_RoadFill", (0.0, -13.2, 6.2), (0.0, -14.4, 0.0), power=240, size=11, size_y=3.0, color="#b7c4e0", shadow=False)
            add_spot("ST_RoadPoolC", (0.4, -5.4, 8.0), (0.2, -14.8, 0.0), power=300, color="#ffe0b8", size=70, blend=0.72)
            add_spot("ST_RoadPoolL", (-6.0, -6.0, 7.4), (-5.2, -12.8, 0.0), power=170, color="#ffe0b8", size=66, blend=0.72)
            # subtle rim on the dark graphite hatchback (lowered so the paint stays deep)
            add_area("ST_CarRim", (2.6, -10.6, 3.4), (-3.0, -11.6, 0.85), power=12, size=2.5, color="#9DB6E8", shadow=False)
            _add_bloom(threshold=0.80, strength=1.0, size=0.55)

        return _finalize(asset, "T3_ShreeMansion", parts, views, stage, samples=32,
                         extra={"approximate": True, "night_scene": True,
                                "reference_photo": "refs/building/real/clubt3_ext_02.png (internal QA reference only; not shipped, not pixel-copied)",
                                "missing_reference": "measured façade drawings / floor plan / staircase geometry",
                                "confirmed_context": "Shree Mansion A/17 City Centre Sec 4 Bokaro; ground Kisna jewellery showroom; upper floors IPEC pre-engineering coaching; 2nd floor Club T3 GYM. Tenant names are typographic recreations requested by owner; car plate is a placeholder (JH 09 CT 0001).",
                                "credits": "Poly Haven CC0 textures (asphalt_04, concrete_pavers_02, painted_metal_shutter, plaster_grey_04) + OFL fonts Playfair Display / Great Vibes / Manrope / Saira Condensed; all signage artwork generated in-house by blender/scripts/make_mansion_textures.py"})

    if key == "city":
        asset = "T3_CITY_BokaroDistrict_v01"
        reset(asset); m = std_mats()
        parts = build_bokaro_city(m)
        views = [
            {"name": "matched", "loc": (-380, -470, 290), "target": (0, 0, 8), "lens": 30},
            {"name": "front", "loc": (0, -3, 740), "target": (0, 0, 0), "lens": 34},
            {"name": "side", "loc": (520, -80, 260), "target": (0, 0, 5), "lens": 32},
            {"name": "three_quarter", "loc": (-350, 420, 250), "target": (0, 0, 6), "lens": 32},
        ]
        def stage():
            setup_world("#31456E", 0.9)
            add_sun("ST_CitySun", (0.55, 0.75, -0.42), power=5.4, color="#FFC68E", angle=3.5)
            add_area("ST_CitySky", (-180, -240, 420), (0, 0, 0), power=26000, size=600, color="#9DBBFF", shadow=False)
            add_area("ST_CityWarm", (-320, -140, 160), (0, 0, 12), power=9000, size=260, color="#FFB070", shadow=False)
            # hero building stand-in (unregistered) so the district scale reads
            build_shree_mansion(m)
        return _finalize(asset, "T3_BokaroDistrict", parts, views, stage, res=(1024, 768), samples=20,
                         extra={"osm_attribution": "© OpenStreetMap contributors (ODbL 1.0); road/park outlines from Overpass 600 m query; buildings are procedural approximations",
                                "approximate_city_fill": True, "radius_m": 600})

    if key == "sky":
        asset = "T3_CITY_SkyAtmosphere_v01"
        reset(asset); m = std_mats()
        parts = build_sky_deck(m)
        views = [
            {"name": "matched", "loc": (0, -60, 18), "target": (-60, 380, 42), "lens": 28},
            {"name": "front", "loc": (-10, -95, 10), "target": (-30, 420, 35), "lens": 32},
            {"name": "side", "loc": (65, -55, 24), "target": (-20, 360, 45), "lens": 28},
            {"name": "three_quarter", "loc": (-35, -20, 80), "target": (10, 280, 5), "lens": 24},
        ]
        def stage():
            setup_world("#0A1020", 0.3)
            # Render-only quality: dithered alpha draws the 9 overlapping cloud cards correctly in EEVEE.
            # (GLB already exported above with BLENDED alpha materials for Three.js.) No sun lamp needed:
            # the sky is emissive; a lamp only adds harsh speculars on the dome.
            for m in bpy.data.materials:
                if m.name.startswith("T3_Cloud_") or m.name.startswith("T3_Sun_Halo"):
                    try:
                        m.surface_render_method = "DITHERED"
                    except Exception:
                        pass
        return _finalize(asset, "T3_SkyAtmosphere", parts, views, stage, res=(960, 720), samples=48,
                         extra={"technique": "procedural golden-hour gradient dome + layered feathered cloud cards (no volumetric VDB)",
                                "original_textures": ["sky_golden_hour.png", "cloud_bank_a.png", "cloud_bank_b.png", "cloud_wisp.png"]})

    raise ValueError("unknown exterior key " + key)
