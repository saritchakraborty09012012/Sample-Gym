"""Asset build runner — executed inside background Blender via MCP.
Usage: wrapper file sets RUN_KEY and execs this file.
"""
import sys, os, time, json, traceback
SCRIPTS = os.path.dirname(os.path.abspath(__file__))
if SCRIPTS not in sys.path:
    sys.path.insert(0, SCRIPTS)
import importlib
import t3lib
importlib.reload(t3lib)
from t3lib import *   # noqa
import t3_equipment
importlib.reload(t3_equipment)
import t3_env
importlib.reload(t3_env)
try:
    import t3_exterior
    importlib.reload(t3_exterior)
except Exception as _e:
    t3_exterior = None

R = math.radians


def _equip(asset_id, builder, name, views, samples=40, res=(960, 720), studio_kw=None, floor_z=0.0,
           extra_mat=None, stage_floor_color="#22252B", floor_rough=0.32, join=True, extra_info=None, public=True):
    reset(asset_id)
    m = std_mats()
    parts = builder(m)
    group = parts
    if join:
        grp = join_group(name, parts, export=True, asset_id=asset_id)
        group = grp
    stage_studio(floor_z=floor_z, **(studio_kw or {}),
                 floor_color=stage_floor_color, floor_rough=floor_rough)
    # hide stage floor from export list already (not registered)
    info = finalize_asset(asset_id, views, glb_filename=(asset_id + ".glb"), res=res, samples=samples, extra_info=extra_info)
    return info


def _views_for(front_dist, side_dist, q_dist, z_front=1.1, z_side=1.0, z_q=1.7, target=(0, 0, 0.75), lens=45, qlens=None, flens=None, slens=None):
    tx, ty, tz = target
    return [
        {"name": "matched", "loc": (tx + front_dist * 0.28, ty - front_dist, tz + z_front * 0.35), "target": target, "lens": flens or lens},
        {"name": "front", "loc": (tx, ty - front_dist, tz + (z_front - tz) * 0.55), "target": target, "lens": flens or lens},
        {"name": "side", "loc": (tx + side_dist, ty - 0.05, tz + (z_side - tz) * 0.55), "target": target, "lens": slens or lens},
        {"name": "three_quarter", "loc": (tx + q_dist * 0.62, ty - q_dist * 0.78, z_q), "target": target, "lens": qlens or lens},
    ]


def build_equipment(key):
    t0 = time.time()
    if key == "treadmill":
        asset = "T3_GYM_Treadmill_v01"
        views = _views_for(3.9, 4.3, 3.9, z_front=1.25, z_side=1.15, z_q=1.9, target=(0, 0.05, 0.78), lens=50)
        return _equip(asset, t3_equipment.build_treadmill, "T3_Treadmill", views)
    if key == "spin_bike":
        asset = "T3_GYM_SpinBike_v01"
        views = _views_for(2.75, 3.0, 2.7, z_front=1.0, z_side=0.95, z_q=1.45, target=(0, 0.0, 0.62), lens=52)
        return _equip(asset, t3_equipment.build_spin_bike, "T3_SpinBike", views)
    if key == "rower":
        asset = "T3_GYM_Rower_v01"
        views = _views_for(3.5, 3.9, 3.4, z_front=1.05, z_side=1.0, z_q=1.6, target=(0, -0.02, 0.52), lens=52)
        return _equip(asset, t3_equipment.build_rower, "T3_Rower", views)
    if key == "bench_dumbbell":
        asset = "T3_GYM_BenchDumbbell_v01"
        views = _views_for(4.0, 4.4, 4.0, z_front=1.25, z_side=1.2, z_q=2.0, target=(0, 0.12, 0.62), lens=46)
        return _equip(asset, t3_equipment.build_bench_and_rack, "T3_BenchDumbbell", views,
                      studio_kw={"key_power": 1000, "fill_power": 420, "rim_power": 900})
    if key == "squat_rack":
        asset = "T3_GYM_SquatRack_v01"
        views = _views_for(5.4, 5.8, 5.2, z_front=1.6, z_side=1.5, z_q=2.9, target=(0, 0, 1.22), lens=44)
        return _equip(asset, t3_equipment.build_squat_rack, "T3_SquatRack", views,
                      studio_kw={"key_power": 1200, "fill_power": 480, "rim_power": 1100})
    if key == "cable_machine":
        asset = "T3_GYM_CableMachine_v01"
        views = _views_for(5.2, 5.6, 5.0, z_front=1.45, z_side=1.4, z_q=2.75, target=(0, 0.22, 1.18), lens=44)
        return _equip(asset, t3_equipment.build_cable_machine, "T3_CableMachine", views,
                      studio_kw={"key_power": 1200, "fill_power": 480, "rim_power": 1000})
    if key == "yoga_props":
        asset = "T3_GYM_YogaProps_v01"
        views = [
            {"name": "matched", "loc": (1.55, -2.35, 1.45), "target": (0.05, 0.02, 0.18), "lens": 48},
            {"name": "front", "loc": (0.05, -2.65, 0.95), "target": (0.05, 0.0, 0.2), "lens": 48},
            {"name": "side", "loc": (2.55, 0.15, 1.0), "target": (0.0, 0.0, 0.2), "lens": 48},
            {"name": "three_quarter", "loc": (-1.9, -2.1, 1.75), "target": (0.05, 0.0, 0.16), "lens": 46},
        ]
        return _equip(asset, t3_equipment.build_yoga_props, "T3_YogaProps", views, floor_z=0.0,
                      studio_kw={"key_power": 750, "fill_power": 380, "rim_power": 620, "key_loc": (3.6, -3.8, 4.4)},
                      stage_floor_color="#D9D2C4", floor_rough=0.5)
    raise ValueError("unknown equipment key " + key)


def build_artwork(key="artwork_panel"):
    asset = "T3_GYM_ArtworkPanel_v01"
    reset(asset)
    m = std_mats()
    # D-029: the entry-wall artwork panel (invented sentinel illustration) was removed at the owner's
    # request; only the two owner-supplied prints remain in this asset.
    parts = t3_env.build_owner_wall_art(m)
    grp = join_group("T3_ArtworkPanel", parts, export=True, asset_id=asset)
    # back-wall backdrop for the two owner prints (render context only, baked into the gym shell at runtime)
    box("STAGE_OwnerBackWall", (8.4, 0.2, 4.2), (-4.6, 14.55, 1.9), mat("T3_Gallery_BackWall", "#DCD7CA", roughness=0.88))
    box("STAGE_OwnerWainscot", (8.4, 0.04, 0.95), (-4.6, 14.42, 0.475), mat("T3_Gallery_BackWains", "#8E9296", roughness=0.8))
    box("STAGE_OwnerWainsTrim", (8.4, 0.05, 0.035), (-4.6, 14.415, 0.965), mat("T3_Gallery_BackTrim", "#9AA0A6", roughness=0.45))
    box("STAGE_OwnerSkirt", (8.4, 0.045, 0.13), (-4.6, 14.415, 0.065), mat("T3_Gallery_BackSkirt", "#101114", roughness=0.5))
    setup_world("#08090C", 0.25)
    # lighting for the owner prints on the back wall
    add_spot("GAL_OwnerSpot", (-4.93, 11.6, 3.0), (-4.93, 14.35, 1.72), power=330, color="#FFE6C6", size=48, blend=0.6)
    add_area("GAL_OwnerFill", (-4.93, 12.2, 2.2), (-4.93, 14.35, 1.72), power=75, size=2.6, color="#FFEBD6", shadow=False)
    add_area("GAL_OwnerWallL", (-6.0, 14.2, 3.1), (-5.9, 14.4, 1.4), power=45, size=1.0, color="#FFD8A8", shadow=False)
    add_area("GAL_OwnerWallR", (-3.6, 14.2, 3.1), (-3.8, 14.4, 1.4), power=45, size=1.0, color="#FFD8A8", shadow=False)
    views = [
        # owner prints (back wall, left of the slogan)
        {"name": "owner_wall", "loc": (-4.93, 10.95, 1.74), "target": (-4.93, 14.35, 1.70), "lens": 42},
        {"name": "owner_wall_angle", "loc": (-3.55, 10.55, 1.78), "target": (-4.75, 14.35, 1.70), "lens": 40},
        {"name": "owner_warrior", "loc": (-5.42, 12.35, 1.74), "target": (-5.42, 14.35, 1.72), "lens": 42},
        {"name": "owner_tiger", "loc": (-4.42, 12.35, 1.74), "target": (-4.42, 14.35, 1.72), "lens": 42},
    ]
    info = finalize_asset(asset, views, glb_filename=asset + ".glb", res=(960, 720), samples=40,
                          extra_info={"owner_wall_art": {"prints": ["refs/owner_art/owner_art_warrior_896x1200.jpg", "refs/owner_art/owner_art_tiger_896x1200.jpg"],
                                                          "placement": "back wall, left of TRAIN/TRANSFORM/THRIVE slogan, above grey wainscot",
                                                          "supplied_by": "gym owner (owner-supplied wall art)"},
                                      "entry_wall_artwork": "none - the invented sentinel panel was removed; the copyrighted anime mural in the walkthrough is not reproduced (D-029)"})
    return info


def main():
    key = globals().get("RUN_KEY", "treadmill")
    kind = globals().get("RUN_KIND", "equipment")
    if kind == "equipment":
        info = build_equipment(key)
    elif kind == "artwork":
        info = build_artwork(key)
    elif kind == "interior":
        import t3_build_interior
        importlib.reload(t3_build_interior)
        info = t3_build_interior.build(key)
    elif kind == "exterior":
        # reload the night-mansion submodules in dependency order so edits take effect
        # (a plain `import t3_build_exterior` re-uses modules cached from earlier runs)
        for _mn in ("t3_mansion_util", "t3_mansion_street", "t3_mansion_facade", "t3_mansion"):
            try:
                _mod = importlib.import_module(_mn)
                importlib.reload(_mod)
            except Exception as _re:
                print("reload skipped", _mn, _re)
        import t3_build_exterior
        importlib.reload(t3_build_exterior)
        info = t3_build_exterior.build(key)
    else:
        raise ValueError(kind)
    print("T3_BUILD_RESULT " + json.dumps({k: info[k] for k in ("asset_id", "glb", "glb_bytes", "stats", "total_seconds") if k in info})[:3500])
    _result = info


main()
