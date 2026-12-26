"""Shree Mansion, A/17 City Centre, Sector 4, Bokaro - NIGHT-PHOTOREAL exterior + street set.

Rebuild of the Club T3 GYM building exterior (asset T3_CITY_ShreeMansion_v01) modelled on the owner's
night street photo of the real block (reference only, never shipped or pixel-copied):
  ground   jewellery showroom (KISNA) arched display bays + stair lobby to Club T3 GYM (2nd floor)
  z 3.05   deep navy KISNA fascia - fairy-light strands, quatrefoil K wreath, extended serif wordmark
  z 5.05   charcoal band with backlit CLUB T3 GYM box sign
  z 6.42   lit gym window row - warm hanging bulbs, white ceiling fans, blue neon chevrons / crosses
  z 8.32   maroon IPEC board ("for IIT-JEE")
  z 9.66   white-framed dark window row
  z 11.55  thick cream chajja
  z 12.65  dark upper storey, windows, AC, parapet, rooftop tanks / bulkhead / mast
Plus neighbouring buildings (left hoarding block, right lane + shops with scaffolding), tiled
sidewalk, kerb, wet-look asphalt road, scooter row, dark hatchback (placeholder plate JH 09 CT 0001),
trees, street lamps, utility poles + cables and a distant lit skyline. All original procedural /
CC0-textured / in-house typographic artwork. No real logos, plates or people are reproduced.
"""
import math
import random

from t3lib import box, plane, cyl, sphere, torus, tube, beam, text_mesh, mat, place, std_mats
from t3_mansion_util import tex_mat, quad, front_panel, side_panel_x, wire, blob, glow_card
from t3_mansion_facade import (mansion_mats, build_facade, BW, BD, SIDE, Z_GF, Z_CORE_TOP, BAYS)
from t3_mansion_street import (street_mats, add_scooter, build_car, add_tree, add_lamp,
                               add_utility_pole, add_scaffold, add_litter, _card)

R = math.radians


def _env_mats():
    M = {}
    M["pavement"] = tex_mat("MN_Pavement", texture="mansion_pavement_diffuse.jpg",
                            normal="ph_concrete_pavers_02_nor_gl_nor_gl.jpg", normal_strength=0.9,
                            rough_tex="ph_concrete_pavers_02_rough_rough.jpg", roughness=0.75)
    M["road"] = tex_mat("MN_RoadAsphalt", texture="mansion_road_diffuse.jpg",
                        normal="ph_asphalt_04_nor_gl_nor_gl.jpg", normal_strength=1.0,
                        rough_tex="ph_asphalt_04_rough_rough.jpg", roughness=0.55)
    M["kerb"] = mat("MN_KerbConcrete", "#9c9d98", roughness=0.68, coat=0.1)
    M["road_paint"] = mat("MN_RoadPaint", "#cfccc0", roughness=0.62)
    M["puddle"] = mat("MN_Puddle", "#06080c", roughness=0.14, metallic=0.0, coat=0.55)
    M["far_bld"] = mat("MN_FarBuilding", "#0d1526", roughness=0.95)
    M["far_win_warm"] = mat("MN_FarWindowWarm", "#ffd9a0", roughness=0.5, emission="#ffcf8c", emission_strength=1.25)
    M["far_win_cool"] = mat("MN_FarWindowCool", "#cfe2ff", roughness=0.5, emission="#b9d4ff", emission_strength=0.9)
    M["warm_window"] = mat("MN_WarmShopWindow", "#e6c08c", roughness=0.5, emission="#ffd39a", emission_strength=0.78)
    M["warm_window_dim"] = mat("MN_WarmShopWindowDim", "#8f6a44", roughness=0.5, emission="#c78f55", emission_strength=0.36)
    M["bracket_lamp"] = mat("MN_BracketLamp", "#ffe2b4", roughness=0.4, emission="#ffd9a0", emission_strength=3.8)
    M["night_sky"] = tex_mat("MN_NightSky", texture="mansion_night_sky.jpg", roughness=1.0,
                             emission_tex="mansion_night_sky.jpg", emission_strength=1.0)
    M["wire"] = mat("MN_Cable", "#06070a", roughness=0.7)
    M["pot"] = mat("MN_PotTerracotta", "#3c2c24", roughness=0.85)
    M["soil"] = mat("MN_Soil", "#15110d", roughness=0.95)
    M["sign_board_dark"] = mat("MN_ShopSignFrame", "#15171d", roughness=0.5, metallic=0.3)
    M["block_night"] = mat("MN_BlockNight", "#171c27", roughness=0.9)
    M["neon_aqua"] = mat("MN_NeonAqua", "#5fd6ff", roughness=0.35, emission="#35c4ff", emission_strength=3.0)
    M["scaf_tarp"] = mat("MN_ScafTarp", "#2a5a46", roughness=0.9, emission="#1f503c", emission_strength=0.42)
    M["scaf_tarp2"] = mat("MN_ScafTarp2", "#3a5c5a", roughness=0.92, emission="#274a4c", emission_strength=0.40)
    M["work_lamp"] = mat("MN_WorkLamp", "#ffe6bc", roughness=0.4, emission="#ffdfae", emission_strength=5.0)
    return M


def _front_shop(parts, E, x0, x1, y_wall, y_face, z0, z1, material, name):
    parts.append(front_panel(name, x0, x1, z0, z1, y_face, material))


def _sign_box(parts, E, M, cx, cz, w, h, mat_key, y_wall, frame_mat=None, name="sign"):
    """Hanging shop sign: dark frame box + glowing printed panel."""
    parts.append(box(name + "_frame", (w + 0.12, 0.12, h + 0.10), (cx, y_wall - 0.10, cz),
                     frame_mat or E["sign_board_dark"], bevel=0.018))
    parts.append(front_panel(name + "_face", cx - w / 2, cx + w / 2, cz - h / 2, cz + h / 2, y_wall - 0.166, M[mat_key]))


def _window(parts, E, M, name, cx, y, zc, w, h, frame_key="alu_dark", lit=None):
    parts.append(box(name + "_frame", (w + 0.16, 0.10, h + 0.16), (cx, y - 0.04, zc), M[frame_key], bevel=0.015))
    parts.append(box(name + "_glass", (w, 0.03, h), (cx, y - 0.095, zc), M["glass_dark"]))
    if lit:
        parts.append(box(name + "_lit", (w * 0.72, 0.012, h * 0.62), (cx, y - 0.113, zc + 0.02), E[lit]))
    parts.append(box(name + "_mull", (0.05, 0.03, h), (cx, y - 0.115, zc), M["alu_dark"]))


def _plant(parts, E, S, x, y, z=0.15, sc=1.0, seed=0):
    rng = random.Random(seed)
    parts.append(cyl(f"plant_pot_{seed}", 0.20 * sc, 0.42 * sc, (x, y, z + 0.21 * sc), E["pot"], radius2=0.25 * sc, vertices=14, bevel=0.02))
    parts.append(cyl(f"plant_rim_{seed}", 0.265 * sc, 0.05 * sc, (x, y, z + 0.42 * sc), E["pot"], vertices=14))
    parts.append(cyl(f"plant_soil_{seed}", 0.23 * sc, 0.02 * sc, (x, y, z + 0.435 * sc), E["soil"], vertices=14))
    for k in range(4):
        a = k * 1.6 + rng.uniform(-0.3, 0.3)
        rr = rng.uniform(0.05, 0.20) * sc
        parts.append(blob(f"plant_blob_{seed}_{k}", (x + math.cos(a) * rr, y + math.sin(a) * rr * 0.7, z + (0.62 + 0.16 * k) * sc),
                          (0.23 * sc, 0.21 * sc, 0.30 * sc), S["foliage"] if k % 2 else S["foliage2"], seed=seed * 5 + k))
    for k in range(7):
        a = rng.uniform(0, math.tau)
        rr = rng.uniform(0.08, 0.3) * sc
        parts.append(_card(f"plant_card_{seed}_{k}", 0.52 * sc, 0.52 * sc,
                           (x + math.cos(a) * rr, y + math.sin(a) * rr * 0.6, z + rng.uniform(0.6, 1.05) * sc),
                           rz=rng.uniform(0, math.pi), rx=rng.uniform(-0.35, 0.35), mat_=S["leaf"]))


def _neighbours(p, M, E):
    # ── left block (carries the T3 hoarding; the photo's left building) ──────
    lx0, lx1 = -16.8, -7.86
    lcx = (lx0 + lx1) / 2
    p.append(box("nb_left_core", (lx1 - lx0, 9.4, 11.9), (lcx, 0.34 + 4.7, 5.95), E["block_night"]))
    p.append(box("nb_left_parapet", (lx1 - lx0 + 0.2, 0.4, 0.32), (lcx, 0.26, 12.0), M["wall_slate"], bevel=0.02))
    # ground shops: warm lit one at far left, navy shutter in the middle
    p.append(box("nb_left_shopA_frame", (2.3, 0.14, 2.75), (-15.35, 0.30, 1.55), M["alu_dark"], bevel=0.015))
    _front_shop(p, E, -16.35, -14.35, 0.34, 0.22, 0.34, 2.80, E["warm_window"], "nb_left_shopA_glow")
    p.append(box("nb_left_shopA_mull", (0.07, 0.08, 2.5), (-15.35, 0.20, 1.57), M["alu_dark"]))
    p.append(box("nb_left_shopA_rail", (2.0, 0.09, 0.07), (-15.35, 0.20, 2.12), M["alu_dark"]))
    _sign_box(p, E, M, -15.35, 3.30, 2.15, 0.42, "shop_sign_1", 0.34)
    p.append(box("nb_left_shutterB", (2.3, 0.10, 2.62), (-12.15, 0.28, 1.52), M["shutter"], uv_tile=1.5))
    p.append(box("nb_left_shutterB_rail", (2.42, 0.18, 0.16), (-12.15, 0.26, 2.92), M["alu_dark"], bevel=0.02))
    _sign_box(p, E, M, -12.15, 3.32, 2.25, 0.44, "shop_sign_3", 0.34)
    p.append(box("nb_left_pillar", (0.42, 0.5, 3.0), (-13.72, 0.24, 1.5), M["wall_slate"]))
    p.append(box("nb_left_pillar2", (0.42, 0.5, 3.0), (-8.85, 0.24, 1.5), M["wall_slate"]))
    # hoarding board
    # tall vertical festive poster (2.6 m x 3.5 m): frame box + printed face + slim retainer trim
    p.append(box("nb_hoarding_frame", (2.74, 0.16, 3.64), (-10.85, 0.10, 5.75), M["alu_dark"], bevel=0.025))
    p.append(front_panel("nb_hoarding_face", -12.15, -9.55, 4.0, 7.5, 0.012, M["hoarding"]))
    for zz in (4.015, 7.485):
        p.append(box(f"nb_hoard_trim_{zz}", (2.60, 0.03, 0.035), (-10.85, 0.005, zz), M["alu_dark"]))
    # hoarding floodlights + arms above the poster
    for k, fx in enumerate((-11.72, -9.98)):
        p.append(tube(f"nb_hoard_arm_{k}", (fx, 0.22, 7.70), (fx, -0.18, 7.84), 0.022, M["alu_dark"], vertices=6))
        p.append(box(f"nb_hoard_lamp_{k}", (0.32, 0.16, 0.09), (fx, -0.21, 7.82), E["sign_board_dark"], bevel=0.02))
        p.append(box(f"nb_hoard_lens_{k}", (0.26, 0.10, 0.025), (fx, -0.23, 7.765), E["bracket_lamp"]))
    # upper windows (two floors)
    for row, zc in enumerate((8.55, 10.45)):
        for j, cx in enumerate((-15.5, -13.3, -11.1, -9.1)):
            _window(p, E, M, f"nb_left_win_{row}_{j}", cx, 0.34, zc, 1.25, 1.45,
                    lit="warm_window_dim" if (row, j) in ((0, 1), (1, 3)) else None)
    p.append(box("nb_left_band", (lx1 - lx0 + 0.05, 0.30, 0.20), (lcx, 0.24, 6.95), M["wall_slate"]))
    p.append(box("nb_left_ac", (0.78, 0.30, 0.52), (-9.9, 0.15, 7.35), M["ac"], bevel=0.03))

    # ── right lane + right block (shops + scaffold) ─────────────────────────
    rx0, rx1 = 9.35, 17.4
    rcx = (rx0 + rx1) / 2
    p.append(box("nb_right_core", (rx1 - rx0, 8.6, 9.7), (rcx, 0.50 + 4.3, 4.85), M["wall_night"], uv_tile=2.6))
    p.append(box("nb_right_parapet", (rx1 - rx0 + 0.2, 0.42, 0.34), (rcx, 0.42, 9.80), M["wall_grime"], bevel=0.02))
    # shop 1 (lit garments / general store abstraction: warm glow + dark racks)
    p.append(box("nb_r_shop1_frame", (2.62, 0.16, 2.72), (11.2, 0.44, 1.55), M["alu_dark"], bevel=0.015))
    _front_shop(p, E, 9.97, 12.43, 0.50, 0.345, 0.34, 2.80, E["warm_window"], "nb_r_shop1_glow")
    for k, sx in enumerate((10.55, 11.15, 11.75)):
        p.append(box(f"nb_r_shop1_rack_{k}", (0.36, 0.03, 1.55), (sx, 0.325, 1.42), mat(f"MN_RackTone{k}", ("#3a2a22", "#243044", "#4a1f28")[k], roughness=0.85)))
    p.append(box("nb_r_shop1_mull", (0.065, 0.07, 2.5), (11.2, 0.315, 1.57), M["alu_dark"]))
    p.append(box("nb_r_shop1_head", (2.5, 0.14, 0.12), (11.2, 0.34, 2.86), M["alu_dark"]))
    _sign_box(p, E, M, 11.2, 3.26, 2.35, 0.44, "shop_sign_2", 0.50)
    # shop 2 (half-shut)
    p.append(box("nb_r_shop2_shutter", (2.35, 0.10, 1.35), (14.0, 0.44, 0.82), M["shutter"], uv_tile=1.5))
    p.append(box("nb_r_shop2_frame", (2.5, 0.14, 2.72), (14.0, 0.46, 1.55), M["alu_dark"], bevel=0.015))
    _front_shop(p, E, 12.82, 15.18, 0.50, 0.38, 1.52, 2.82, E["warm_window_dim"], "nb_r_shop2_glow")
    p.append(box("nb_r_shop2_mull", (0.065, 0.07, 2.5), (14.0, 0.35, 1.57), M["alu_dark"]))
    _sign_box(p, E, M, 14.0, 3.26, 2.3, 0.43, "shop_sign_4", 0.50)
    # shop 3 (closed)
    p.append(box("nb_r_shop3_shutter", (1.7, 0.10, 2.55), (16.25, 0.45, 1.48), M["shutter"], uv_tile=1.5))
    p.append(box("nb_r_shop3_frame", (1.86, 0.14, 2.68), (16.25, 0.46, 1.52), M["alu_dark"], bevel=0.015))
    _sign_box(p, E, M, 16.25, 3.16, 1.72, 0.36, "shop_sign_5", 0.50)
    # upper windows right block
    for row, zc in enumerate((5.35, 7.55)):
        for j, cx in enumerate((10.55, 12.2, 13.85, 15.5)):
            _window(p, E, M, f"nb_right_win_{row}_{j}", cx, 0.50, zc, 1.25, 1.45,
                    lit="warm_window_dim" if (row, j) in ((1, 1), (0, 2)) else None)
    p.append(box("nb_right_band", (rx1 - rx0 + 0.05, 0.28, 0.22), (rcx, 0.42, 4.22), M["wall_grime"]))
    p.append(box("nb_right_ac", (0.8, 0.30, 0.52), (12.95, 0.30, 8.55), M["ac"], bevel=0.03))
    # lane wall lamp (on the lane-facing side of the right block)
    p.append(tube("nb_lane_arm", (rx0 - 0.02, 3.2, 3.45), (rx0 - 0.45, 3.2, 3.55), 0.025, M["alu_dark"], vertices=6))
    p.append(box("nb_lane_hood", (0.34, 0.22, 0.09), (rx0 - 0.5, 3.2, 3.52), M["alu_dark"], bevel=0.02))
    p.append(sphere("nb_lane_bulb", 0.07, (rx0 - 0.5, 3.2, 3.45), E["bracket_lamp"], segments=10, rings=6))
    # far right block (keeps panorama filled)
    p.append(box("nb_far_core", (8.4, 8.0, 8.3), (21.75, 0.18 + 4.0, 4.15), M["wall_night"], uv_tile=2.6))
    p.append(box("nb_far_parapet", (8.6, 0.42, 0.30), (21.75, 0.10, 8.42), M["wall_grime"]))
    p.append(box("nb_far_shutter", (2.4, 0.10, 2.55), (19.6, 0.14, 1.48), M["shutter"], uv_tile=1.5))
    p.append(box("nb_far_shopframe", (2.56, 0.14, 2.68), (19.6, 0.13, 1.52), M["alu_dark"], bevel=0.01))
    _sign_box(p, E, M, 19.6, 3.14, 2.25, 0.42, "shop_sign_6", 0.18)
    p.append(box("nb_far_shop_glow", (1.9, 0.08, 2.2), (22.4, 0.16, 1.55), E["warm_window_dim"]))
    for j, cx in enumerate((19.4, 21.3, 23.2)):
        _window(p, E, M, f"nb_far_win_{j}", cx, 0.18, 5.6, 1.25, 1.5, lit="warm_window_dim" if j == 1 else None)
    return p


def _skyline(p, E, rng):
    specs = [
        (-27.5, 24.0, 14.0, 10.0, 12.5), (-13.0, 27.0, 13.0, 12.0, 16.5), (2.0, 29.5, 13.0, 10.0, 10.5),
        (17.0, 26.0, 15.0, 12.0, 15.5), (31.0, 22.0, 12.0, 10.0, 11.0), (-36.0, 15.0, 11.0, 10.0, 9.5),
        (38.0, 13.0, 14.0, 12.0, 13.0), (-21.0, 37.0, 16.0, 12.0, 19.0), (9.0, 39.0, 18.0, 12.0, 21.0),
    ]
    for bi, (bx, by, bw, bd, bh) in enumerate(specs):
        p.append(box(f"sky_bld_{bi}", (bw, bd, bh), (bx, by + bd / 2, bh / 2), E["far_bld"]))
        # a wing / setback mass for a less boxy silhouette
        if bi % 2 == 0:
            p.append(box(f"sky_bld_wing_{bi}", (bw * 0.45, bd * 0.8, bh * 0.28), (bx + bw * 0.2, by + bd * 0.4, bh * 1.14), E["far_bld"]))
        # sparse lit windows
        cols = max(3, int(bw / 2.0))
        rows = max(3, int(bh / 2.6))
        for r in range(rows):
            for c in range(cols):
                if rng.random() < 0.085:
                    wx = bx - bw / 2 + (c + 0.5) * bw / cols
                    wz = 2.2 + r * (bh - 3.6) / max(1, rows - 1)
                    p.append(box(f"sky_win_{bi}_{r}_{c}", (0.85, 0.06, 1.0), (wx, by - 0.02, wz),
                                 E["far_win_warm"] if (r * 3 + c + bi) % 3 else E["far_win_cool"]))


def _street(p, M, S, E, rng):
    # ── ground planes ────────────────────────────────────────────────────────
    p.append(box("st_sidewalk", (60.0, 4.90, 0.30), (0, -1.87, 0.0), E["pavement"], uv_tile=1.9))
    p.append(box("st_lane_floor", (1.60, 26.0, 0.30), (8.58, 12.2, 0.0), E["pavement"], uv_tile=1.9))
    p.append(box("st_kerb", (60.0, 0.26, 0.335), (0, -4.43, 0.0), E["kerb"], bevel=0.035, segments=3))
    p.append(box("st_road", (70.0, 24.0, 0.08), (0, -16.5, -0.04), E["road"], uv_tile=3.0))
    # faint dashed centre line further out in the road
    for k in range(15):
        x = -27.0 + k * 3.8
        p.append(box(f"st_road_dash_{k}", (1.7, 0.11, 0.006), (x, -14.2, 0.003), E["road_paint"]))
    # (no painted puddle discs: the wet-reading comes from the darkened asphalt texture + rough spots)
    # drain grate near the kerb
    p.append(box("st_drain", (0.62, 0.36, 0.012), (-2.4, -4.74, 0.006), E["sign_board_dark"]))
    for k in range(4):
        p.append(box(f"st_drain_bar_{k}", (0.5, 0.035, 0.006), (-2.4, -4.62 - k * 0.08, 0.014), M["alu_dark"]))
    add_litter(p, rng, 30, -10.5, 13.0, -12.8, -4.75, 0.0055)

    # ── vehicles ─────────────────────────────────────────────────────────────
    car = build_car(S, tail_left_on=True)
    place(car, loc=(-2.95, -11.05, 0.0), rot_z=R(-8))
    p.extend(car)
    # parked scooter row nose-in at the kerb (rears toward the camera) — irregular spacing / yaw, all unlit
    row = [(-6.55, "body_black", False, 0.10, -5.00), (-5.42, "body_blue", True, -0.16, -4.93),
           (0.28, "body_graphite", True, 0.10, -4.99), (1.02, "body_black", False, -0.06, -4.90),
           (1.72, "body_red", False, 0.18, -5.05), (2.36, "body_black", True, -0.02, -4.95),
           (3.10, "body_white", False, -0.15, -5.02), (3.82, "body_blue", False, 0.09, -4.92),
           (5.88, "body_black", False, 0.14, -4.98), (6.82, "body_cream", False, -0.05, -5.06),
           (7.86, "body_red", False, 0.20, -4.95)]
    sc_scale = [0.97, 1.02, 0.94, 1.0, 1.04, 0.96, 1.01, 0.95, 1.0, 0.93, 1.03]
    for k, (sx, body, topbox, rot, yy) in enumerate(row):
        add_scooter(p, S, sx, yy, rot=rot, z=0.0, scale=sc_scale[k], body_key=body, topbox=topbox, rear_on=False, plate=(k % 5 != 3))
    # two more on the sidewalk near the lobby / lane mouth
    add_scooter(p, S, 6.42, -3.42, rot=0.40, z=0.15, body_key="body_red", rear_on=False)
    add_scooter(p, S, 7.18, -3.02, rot=0.22, z=0.15, body_key="body_black", topbox=True, rear_on=False)

    # ── street furniture / greenery ─────────────────────────────────────────
    add_tree(p, S, 10.35, -3.55, 0.15, 4.9, seed=3, canopy=1.0)
    add_tree(p, S, 16.9, -3.5, 0.15, 4.4, seed=5, canopy=0.95)
    add_tree(p, S, -15.9, -3.55, 0.15, 4.7, seed=8, canopy=0.95)
    for k, (px, py, sc) in enumerate(((7.62, -1.02, 1.1), (5.20, -0.78, 0.95), (-8.35, -0.85, 1.0),
                                       (-14.55, -0.95, 1.05), (-17.9, -0.8, 1.0), (12.75, -0.55, 0.95))):
        _plant(p, E, S, px, py, 0.15, sc, seed=20 + k)

    lamp_heads = []
    lamp_heads.append(add_lamp(p, S, -12.6, -4.02, 0.15, 6.35, 1.5, side=1))
    lamp_heads.append(add_lamp(p, S, 9.05, -4.02, 0.15, 6.35, 1.5, side=-1))
    lamp_heads.append(add_lamp(p, S, -19.5, -4.02, 0.15, 6.35, 1.5, side=1))
    lamp_heads.append(add_lamp(p, S, 20.5, -4.02, 0.15, 6.35, 1.5, side=-1))

    # utility poles + cables kept out at the far ends of the street (no cables across the facade)
    t1 = add_utility_pole(p, S, -19.3, -4.05, 0.15, 8.9)
    t2 = add_utility_pole(p, S, 22.2, -4.08, 0.15, 8.2)
    p.append(wire("st_wire_far_l", (t1[0], t1[1], t1[2] - 0.6), (-34.0, -4.0, 7.6), 0.8, 0.014, E["wire"], n=12))
    p.append(wire("st_wire_far_r", (t2[0], t2[1], t2[2] - 0.6), (38.0, -4.1, 7.4), 0.8, 0.014, E["wire"], n=12))

    # scaffolding in front of the right block (as in the reference street)
    add_scaffold(p, S, 10.55, 13.15, -0.28, z=0.15, levels=(2.05, 3.95, 5.85), top=6.8)
    # tarps / green net panels hanging from the scaffold (dim, original)
    p.append(box("st_scaf_tarp", (1.85, 0.03, 1.75), (12.35, -0.74, 4.88), E["scaf_tarp"],
                 rot=(R(1.5), R(1.0), R(-1.2)), bevel=0.015))
    p.append(box("st_scaf_tarp2", (1.15, 0.03, 1.25), (11.15, -0.74, 5.10), E["scaf_tarp2"],
                 rot=(R(-1.0), R(0.6), R(1.8)), bevel=0.015))
    p.append(box("st_scaf_tarp3", (0.95, 0.03, 1.05), (13.05, -0.74, 2.95), E["scaf_tarp2"],
                 rot=(R(1.0), R(-0.5), R(1.2)), bevel=0.015))
    # temporary work lamp clipped to the scaffold (lights the netting and plaster)
    p.append(sphere("st_scaf_work_bulb", 0.06, (12.55, -1.08, 6.18), E["work_lamp"], segments=10, rings=6))
    p.append(tube("st_scaf_work_cable", (12.55, -1.04, 6.18), (13.15, -0.72, 6.92), 0.008, E["wire"], vertices=5))
    # far night-sky backdrop (emissive gradient: near-black zenith -> blue-grey city-glow horizon)
    p.append(quad("st_sky_backdrop", (-95.0, 56.0, -8.0), (95.0, 56.0, -8.0), (95.0, 56.0, 76.0), (-95.0, 56.0, 76.0), E["night_sky"]))
    return lamp_heads


def build_shree_mansion(m=None):
    """Returns the parts list for the night Shree Mansion set (mats cached per scene in STATE)."""
    m = m or std_mats()
    rng = random.Random(20260418)
    M = mansion_mats()
    E = _env_mats()
    S = street_mats()
    p = []
    p.extend(build_facade(M))
    _neighbours(p, M, E)
    _skyline(p, E, rng)
    _street(p, M, S, E, rng)
    return p
