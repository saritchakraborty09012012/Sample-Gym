"""Build + in-context render for gym interior assets (run via _runner.py, RUN_KIND='interior')."""
import os, time, json, shutil
import bpy
import t3lib
from t3lib import (STATE, reset, std_mats, join_group, export_glb, save_blend, asset_stats, render_views,
                   write_metrics, box, mat, EXPORTS, PUBLIC_MODELS, RENDERS, ROOT, setup_world, add_area)
import t3_env
from t3_env import (build_shell, build_floor_set, build_turf_lane, build_ceiling_lights, build_fans_chandelier,
                    build_text_wall, stage_gym_lighting, H, L, W)


def _cleanup_prefixes(prefixes):
    for o in list(bpy.data.objects):
        if o.get("t3_asset"):
            continue
        if o.name.startswith("STAGE_"):
            continue
        for p in prefixes:
            if o.name.startswith(p):
                bpy.data.objects.remove(o, do_unlink=True)
                break


def _finalize_staged(asset_id, name, parts, views, stage_fn, res=(960, 720), samples=24, extra=None, bright=0.9,
                     stage_world="#06070A"):
    t0 = time.time()
    group = join_group(name, parts, export=True, asset_id=asset_id)
    glb = os.path.join(EXPORTS, asset_id + ".glb")
    size = export_glb(glb)
    pub = os.path.join(PUBLIC_MODELS, asset_id + ".glb")
    os.makedirs(PUBLIC_MODELS, exist_ok=True)
    shutil.copyfile(glb, pub)
    stats = asset_stats()
    blend = save_blend(asset_id)
    stage_fn()
    stage_gym_lighting(bright)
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
        "in_context_render": True,
    }
    if extra:
        info.update(extra)
    write_metrics(asset_id, info)
    return info


def _stage_floor_and_walls(ceiling=False, turf=True, lights=True, fans=True, textwall=True):
    """Rebuild non-exported environment for in-context renders."""
    m = std_mats()
    build_shell(m)
    if ceiling is False:
        _cleanup_prefixes(["shell_ceiling", "shell_beam", "shell_spine", "shell_left_soffit", "shell_conduit",
                           "shell_trunking", "shell_speaker", "shell_back_top_band", "shell_col_collar"])
    build_floor_set(m)
    if turf:
        build_turf_lane(m)
    if lights and ceiling:
        build_ceiling_lights(m)
    if fans and ceiling:
        build_fans_chandelier(m)
    if textwall:
        build_text_wall(m)


def build(key):
    t0 = time.time()
    if key == "gym_shell":
        asset = "T3_GYM_Shell_v01"
        reset(asset); m = std_mats()
        parts = build_shell(m)
        views = [
            {"name": "matched", "loc": (0.12, 0.32, 1.56), "target": (-0.28, 10.0, 1.82), "lens": 19},
            {"name": "front", "loc": (0.0, 0.10, 1.50), "target": (0.0, 11.0, 1.62), "lens": 18},
            {"name": "side", "loc": (-5.25, 13.2, 1.72), "target": (0.9, 4.6, 1.45), "lens": 20},
            {"name": "three_quarter", "loc": (4.85, 6.9, 1.68), "target": (-1.2, 1.4, 1.5), "lens": 20},
        ]
        def stage():
            _stage_floor_and_walls(ceiling=False, textwall=False)
        return _finalize_staged(asset, "T3_GymShell", parts, views, stage, samples=26, bright=0.95)

    if key == "gym_floor":
        asset = "T3_GYM_FloorSet_v01"
        reset(asset); m = std_mats()
        parts = build_floor_set(m)
        views = [
            {"name": "matched", "loc": (0.0, 4.6, 6.2), "target": (0.0, 7.3, 0.0), "lens": 20},
            {"name": "front", "loc": (0.0, 1.25, 1.65), "target": (-0.1, 8.6, 0.55), "lens": 18},
            {"name": "side", "loc": (5.45, 4.2, 2.3), "target": (-1.2, 8.2, 0.0), "lens": 20},
            {"name": "three_quarter", "loc": (-5.2, 3.1, 2.15), "target": (1.3, 8.6, 0.0), "lens": 20},
        ]
        def stage():
            _stage_floor_and_walls(ceiling=False, turf=False, lights=False, fans=False, textwall=False)
            add_area("STAGE_FloorWash", (0, 6.0, 4.4), (0, 7.0, 0), power=520, size=7.0, color="#FFEBD4", shadow=True)
            add_area("STAGE_FloorWash2", (0, 12.8, 3.6), (0, 12.0, 0), power=260, size=4.0, color="#DCE8FF", shadow=True)
        return _finalize_staged(asset, "T3_GymFloorSet", parts, views, stage, samples=24, bright=0.8)

    if key == "gym_lights":
        asset = "T3_GYM_CeilingLights_v01"
        reset(asset); m = std_mats()
        parts = build_ceiling_lights(m)
        views = [
            {"name": "matched", "loc": (0.02, 0.35, 1.52), "target": (-0.15, 8.6, 2.62), "lens": 21},
            {"name": "front", "loc": (1.05, 2.2, 1.42), "target": (-0.35, 7.8, 2.78), "lens": 24},
            {"name": "side", "loc": (4.95, 6.35, 1.62), "target": (-0.35, 6.5, 2.64), "lens": 24},
            {"name": "three_quarter", "loc": (-4.65, 11.6, 1.72), "target": (0.25, 7.1, 2.68), "lens": 24},
        ]
        def stage():
            build_shell(m); build_floor_set(m); build_turf_lane(m); build_fans_chandelier(m)
        return _finalize_staged(asset, "T3_CeilingLights", parts, views, stage, samples=26, bright=0.82)

    if key == "gym_fans":
        asset = "T3_GYM_FansChandelier_v01"
        reset(asset); m = std_mats()
        parts = build_fans_chandelier(m)
        views = [
            {"name": "matched", "loc": (0.05, 0.28, 1.42), "target": (0.22, 7.4, 2.86), "lens": 21},
            {"name": "front", "loc": (3.35, 4.3, 1.50), "target": (3.78, 8.4, 2.80), "lens": 24},
            {"name": "side", "loc": (5.35, 10.35, 1.45), "target": (2.35, 8.3, 2.86), "lens": 25},
            {"name": "three_quarter", "loc": (-3.9, 10.0, 1.45), "target": (0.35, 7.0, 2.98), "lens": 23},
        ]
        def stage():
            _stage_floor_and_walls(ceiling=True, turf=True, lights=False, fans=False, textwall=True)
            # dim linear tubes temp so interior is readable
            build_temp_plain_tubes(m)
        return _finalize_staged(asset, "T3_FansChandelier", parts, views, stage, samples=26, bright=0.86)

    if key == "gym_turf":
        asset = "T3_GYM_TurfLane_v01"
        reset(asset); m = std_mats()
        parts = build_turf_lane(m)
        views = [
            {"name": "matched", "loc": (0.0, 0.20, 1.05), "target": (0.0, 10.4, 1.05), "lens": 20},
            {"name": "front", "loc": (0.0, 3.2, 1.62), "target": (0.0, 9.5, 0.15), "lens": 22},
            {"name": "side", "loc": (3.85, 8.7, 1.18), "target": (-0.1, 9.3, 0.40), "lens": 26},
            {"name": "three_quarter", "loc": (0.0, 12.1, 1.70), "target": (0.0, 4.0, 0.10), "lens": 22},
        ]
        def stage():
            build_shell(m); build_floor_set(m); build_ceiling_lights(m); build_fans_chandelier(m); build_text_wall(m)
        return _finalize_staged(asset, "T3_TurfLane", parts, views, stage, samples=26, bright=0.9)

    if key == "gym_wallsign":
        asset = "T3_GYM_WallSignage_v01"
        reset(asset); m = std_mats()
        parts = build_text_wall(m)
        views = [
            {"name": "matched", "loc": (-3.55, 9.1, 1.62), "target": (-2.45, 14.35, 1.64), "lens": 40},
            {"name": "front", "loc": (-2.50, 9.1, 1.65), "target": (-2.50, 14.35, 1.62), "lens": 42},
            {"name": "side", "loc": (-4.25, 8.9, 1.60), "target": (-2.45, 14.35, 1.66), "lens": 38},
            {"name": "three_quarter", "loc": (0.05, 3.7, 1.56), "target": (0.05, 0.05, 2.66), "lens": 31},
        ]
        def stage():
            build_shell(m); build_floor_set(m); build_turf_lane(m); build_ceiling_lights(m); build_fans_chandelier(m)
        return _finalize_staged(asset, "T3_WallSignage", parts, views, stage, samples=26, bright=0.94)

    raise ValueError("unknown interior key " + key)


def build_temp_plain_tubes(m):
    """Dim helpers for context (not exported)."""
    for i, (cx, cy) in enumerate(((-4.35, 1.6), (-4.35, 5.0), (-4.35, 9.0), (-3.2, 12.6), (3.3, 1.6), (3.9, 6.1), (4.9, 11.9), (-3.6, 13.7))):
        box(f"STAGE_tmptube_{i}", (1.45, 0.06, 0.03), (cx, cy, H - 0.09), m["warm_emit"])
