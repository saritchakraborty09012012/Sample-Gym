"""Street-life props for the night Shree Mansion set: generic scooters, a generic dark hatchback,
trees with leaf cards, street lamps, utility pole + cables, scaffolding and litter.
All original generic shapes - no brand logos, no real number plates, no people."""
import math
import random

import bpy
from mathutils import Euler, Vector

from t3lib import box, cyl, sphere, torus, tube, beam, mat, place
from t3_mansion_util import tex_mat, quad, front_panel, wire, blob

R = math.radians


def street_mats():
    S = {}
    S["rubber"] = mat("SM_Rubber", "#0c0d10", roughness=0.86)
    S["scaf"] = mat("SM_ScaffoldSteel", "#6a707c", metallic=0.6, roughness=0.42)
    S["rim"] = mat("SM_AlloyRim", "#676d78", metallic=0.85, roughness=0.4)
    S["darksteel"] = mat("SM_DarkSteel", "#2c3038", metallic=0.8, roughness=0.42)
    S["chrome"] = mat("SM_Chrome", "#a9aeb6", metallic=1.0, roughness=0.2)
    S["seat"] = mat("SM_SeatVinyl", "#15161a", roughness=0.72)
    S["glass_dark"] = mat("SM_TintedGlass", "#070a0f", roughness=0.06, metallic=0.4, coat=0.7)
    S["body_black"] = mat("SM_Body_Black", "#0f1115", metallic=0.65, roughness=0.26, coat=0.55)
    S["body_graphite"] = mat("SM_Body_Graphite", "#2a2e36", metallic=0.6, roughness=0.28, coat=0.5)
    S["body_red"] = mat("SM_Body_Maroon", "#641018", metallic=0.5, roughness=0.28, coat=0.5)
    S["body_blue"] = mat("SM_Body_Navy", "#142444", metallic=0.5, roughness=0.28, coat=0.5)
    S["body_white"] = mat("SM_Body_White", "#b9bdc4", metallic=0.15, roughness=0.3, coat=0.45)
    S["body_cream"] = mat("SM_Body_Cream", "#9e927c", metallic=0.15, roughness=0.34, coat=0.35)
    S["tail"] = mat("SM_TailLamp", "#3a0806", roughness=0.35, emission="#ff2416", emission_strength=1.55)
    S["tail_dim"] = mat("SM_TailLamp_Dim", "#2a0605", roughness=0.35, emission="#8a1008", emission_strength=0.03)
    S["indicator"] = mat("SM_Indicator", "#5a2c10", roughness=0.4, emission="#ff8a1c", emission_strength=0.30)
    S["head"] = mat("SM_Headlamp", "#c9c3b2", roughness=0.15, emission="#fff1d2", emission_strength=0.9)
    S["plate_box"] = mat("SM_PlateHolder", "#1a1c20", roughness=0.6, metallic=0.2)
    S["tail_clear"] = mat("SM_TailClear", "#b9c0c8", roughness=0.16, metallic=0.25, coat=0.5)
    S["head_off"] = mat("SM_HeadlampOff", "#7d8896", roughness=0.12, metallic=0.35, coat=0.6)
    S["plate"] = tex_mat("SM_NumberPlate", texture="mansion_numberplate.jpg", roughness=0.5, emission_tex="mansion_numberplate.jpg", emission_strength=0.22)
    S["leaf"] = tex_mat("SM_LeafCard", texture="mansion_leaf_card.png", roughness=0.85, alpha_from_tex=True)
    S["trunk"] = mat("SM_TreeBark", "#33291f", roughness=0.95)
    S["foliage"] = mat("SM_Foliage", "#15271a", roughness=0.95)
    S["foliage2"] = mat("SM_Foliage2", "#1c3220", roughness=0.95)
    return S


# ── scooter / motorcycle (generic, rear faces -Y in local space) ─────────────
def build_scooter(S, chrome_bar=True, topbox=False, body_key="body_black", rear_on=True, plate=True):
    p = []
    body = S[body_key]
    dark = S["body_black"]
    # wheels
    for tag, wy in (("f", 0.58), ("r", -0.58)):
        p.append(torus(f"sc_{tag}_tyre", 0.205, 0.062, (0, wy, 0.267), S["rubber"], rot=(0, R(90), 0), major_segments=22, minor_segments=8))
        p.append(cyl(f"sc_{tag}_rim", 0.135, 0.085, (0, wy, 0.267), S["rim"], rot=(0, R(90), 0), vertices=18))
        p.append(cyl(f"sc_{tag}_hub", 0.045, 0.11, (0, wy, 0.267), S["darksteel"], rot=(0, R(90), 0), vertices=12))
    # front fork + fender
    for sx in (-1, 1):
        p.append(tube(f"sc_fork_{sx}", (sx * 0.075, 0.58, 0.27), (sx * 0.06, 0.46, 0.86), 0.024, S["darksteel"], vertices=8))
    p.append(box("sc_fender_f", (0.17, 0.34, 0.045), (0, 0.58, 0.50), body, rot=(R(8), 0, 0), bevel=0.02))
    # handlebar, grips, headlight nacelle
    p.append(tube("sc_bar", (-0.32, 0.43, 1.01), (0.32, 0.43, 1.01), 0.02, S["darksteel"], vertices=10))
    for sx in (-1, 1):
        p.append(tube(f"sc_grip_{sx}", (sx * 0.24, 0.43, 1.01), (sx * 0.33, 0.43, 1.01), 0.028, S["rubber"], vertices=8))
        p.append(tube(f"sc_mirror_stalk_{sx}", (sx * 0.21, 0.43, 1.01), (sx * 0.30, 0.45, 1.23), 0.012, S["darksteel"], vertices=6))
        p.append(sphere(f"sc_mirror_{sx}", 0.062, (sx * 0.31, 0.455, 1.26), dark, segments=12, rings=8, scale=(1.0, 0.38, 0.8)))
    p.append(box("sc_head_cowl", (0.30, 0.20, 0.24), (0, 0.50, 0.93), body, rot=(R(-10), 0, 0), bevel=0.06))
    p.append(cyl("sc_head_lens", 0.088, 0.05, (0, 0.605, 0.935), S["head"], rot=(R(90), 0, 0), vertices=16))
    # leg shield / apron
    p.append(box("sc_apron", (0.44, 0.11, 0.66), (0, 0.45, 0.63), body, rot=(R(-11), 0, 0), bevel=0.05))
    p.append(box("sc_apron_inner", (0.36, 0.05, 0.5), (0, 0.39, 0.60), dark, rot=(R(-11), 0, 0), bevel=0.02))
    for sx in (-1, 1):
        p.append(box(f"sc_ind_f_{sx}", (0.05, 0.05, 0.045), (sx * 0.195, 0.49, 0.76), S["tail_dim"], bevel=0.015))
    # floorboard
    p.append(box("sc_floor", (0.40, 0.55, 0.07), (0, 0.10, 0.355), dark, bevel=0.025))
    for k in range(3):
        p.append(box(f"sc_floor_rib_{k}", (0.34, 0.025, 0.012), (0, 0.0 + k * 0.095, 0.395), S["rubber"]))
    # rear body / cowl
    p.append(box("sc_body_main", (0.38, 0.86, 0.36), (0, -0.36, 0.60), body, bevel=0.07, segments=3))
    for sx in (-1, 1):
        p.append(box(f"sc_side_panel_{sx}", (0.08, 0.62, 0.30), (sx * 0.195, -0.40, 0.585), body, rot=(0, R(sx * 7), 0), bevel=0.035))
    p.append(box("sc_under_seat", (0.34, 0.52, 0.2), (0, -0.36, 0.80), dark, bevel=0.04))
    # seat
    p.append(box("sc_seat", (0.34, 0.70, 0.115), (0, -0.33, 0.855), S["seat"], rot=(R(-4), 0, 0), bevel=0.055, segments=3))
    p.append(box("sc_seat_step", (0.32, 0.26, 0.09), (0, -0.02, 0.84), S["seat"], bevel=0.045))
    # grab rail
    if chrome_bar:
        p.append(tube("sc_rail_a", (-0.16, -0.70, 0.82), (-0.19, -0.78, 0.90), 0.018, S["darksteel"], vertices=8))
        p.append(tube("sc_rail_b", (0.16, -0.70, 0.82), (0.19, -0.78, 0.90), 0.018, S["darksteel"], vertices=8))
        p.append(tube("sc_rail_top", (-0.19, -0.78, 0.90), (0.19, -0.78, 0.90), 0.018, S["darksteel"], vertices=8))
    # rear mudguard + tyre hugger
    p.append(box("sc_mudguard_r", (0.17, 0.38, 0.035), (0, -0.70, 0.535), dark, rot=(R(-24), 0, 0), bevel=0.02))
    # tail lamp, indicators (parked scooters: unlit dark lenses)
    p.append(box("sc_tail", (0.17, 0.055, 0.08), (0, -0.805, 0.70), S["tail"] if rear_on else S["tail_dim"], bevel=0.022))
    for sx in (-1, 1):
        p.append(sphere(f"sc_ind_r_{sx}", 0.032, (sx * 0.185, -0.79, 0.685), S["indicator"] if rear_on else S["tail_dim"], segments=10, rings=6, scale=(1, 0.7, 1)))
    # rear fender flap
    p.append(box("sc_flap", (0.2, 0.035, 0.26), (0, -0.845, 0.325), S["rubber"], rot=(R(-14), 0, 0), bevel=0.012))
    # number plate (placeholder JH 09 CT 0001)
    if plate:
        p.append(box("sc_plate_holder", (0.27, 0.03, 0.15), (0, -0.855, 0.50), S["plate_box"], rot=(R(-12), 0, 0), bevel=0.008))
        p.append(front_panel("sc_plate", -0.118, 0.118, -0.052, 0.052, 0.0, S["plate"]))
        place(p[-1], loc=(0, -0.878, 0.50), rot_z=0.0)
    # exhaust + engine block
    p.append(tube("sc_exhaust", (0.12, -0.12, 0.27), (0.21, -0.74, 0.335), 0.048, S["darksteel"], vertices=10))
    p.append(cyl("sc_muffler_tip", 0.035, 0.07, (0.212, -0.765, 0.338), S["chrome"], rot=(R(83), 0, 0), vertices=10))
    p.append(box("sc_engine", (0.26, 0.34, 0.22), (0, -0.26, 0.30), dark, bevel=0.04))
    # side stand (left)
    p.append(tube("sc_stand", (-0.20, -0.2, 0.28), (-0.34, -0.34, 0.02), 0.016, S["darksteel"], vertices=6))
    if topbox:
        p.append(box("sc_topbox", (0.37, 0.37, 0.30), (0, -0.82, 1.02), S["body_graphite"], bevel=0.045, segments=3))
        p.append(box("sc_topbox_reflector", (0.28, 0.02, 0.05), (0, -1.01, 1.0), S["tail_dim"], bevel=0.01))
        p.append(box("sc_topbox_rack", (0.32, 0.30, 0.03), (0, -0.80, 0.86), S["darksteel"]))
    return p


def add_scooter(parts, S, x, y, rot=0.0, z=0.0, scale=1.0, **kw):
    sc = build_scooter(S, **kw)
    place(sc, (x, y, z), rot, scale=scale)
    parts.extend(sc)


# ── dark hatchback (generic; rear faces -Y, placeholder plate) ───────────────
def build_car(S, paint=None, tail_left_on=True):
    """Sleek generic dark-graphite hatchback seen from the rear three-quarter (rear faces -Y)."""
    p = []
    paint = paint or mat("SM_CarPaint", "#1a1e26", metallic=0.78, roughness=0.30, coat=0.30)
    bumper = mat("SM_CarBumper", "#14171e", metallic=0.5, roughness=0.34, coat=0.3)
    trim = mat("SM_CarTrim", "#06070a", roughness=0.6)
    # wheels: low-profile tyres, alloy rims, hub caps
    for sx in (-1, 1):
        for wy in (-1.19, 1.22):
            p.append(torus(f"car_tyre_{sx}_{wy}", 0.215, 0.085, (sx * 0.775, wy, 0.30), S["rubber"], rot=(0, R(90), 0), major_segments=24, minor_segments=10))
            p.append(cyl(f"car_rim_{sx}_{wy}", 0.185, 0.12, (sx * 0.787, wy, 0.30), S["rim"], rot=(0, R(90), 0), vertices=20))
            p.append(cyl(f"car_rimcap_{sx}_{wy}", 0.065, 0.13, (sx * 0.79, wy, 0.30), S["darksteel"], rot=(0, R(90), 0), vertices=12))
    # lower body + shoulder (low beltline so the glasshouse reads tall)
    p.append(box("car_body_lower", (1.70, 3.84, 0.54), (0, 0, 0.64), paint, bevel=0.16, segments=4))
    p.append(box("car_body_shoulder", (1.68, 3.80, 0.26), (0, -0.02, 0.955), paint, bevel=0.115, segments=4))
    p.append(box("car_hood", (1.52, 1.05, 0.07), (0, 1.27, 1.045), paint, rot=(R(5), 0, 0), bevel=0.04))
    # cabin / greenhouse (rounded) + roof panel
    p.append(box("car_cabin", (1.44, 2.34, 0.46), (0, -0.34, 1.24), paint, bevel=0.19, segments=4))
    p.append(box("car_roof", (1.27, 1.70, 0.045), (0, -0.42, 1.472), paint, bevel=0.028))
    # side glazing band + pillars
    p.append(box("car_side_glass", (1.452, 1.66, 0.30), (0, -0.36, 1.245), S["glass_dark"], bevel=0.075, segments=3))
    for sx in (-1, 1):
        p.append(box(f"car_apillar_{sx}", (0.035, 0.10, 0.34), (sx * 0.722, 0.43, 1.245), trim, rot=(R(42), 0, 0)))
        p.append(box(f"car_bpillar_{sx}", (0.035, 0.10, 0.33), (sx * 0.722, -0.40, 1.245), trim))
        p.append(box(f"car_cpillar_{sx}", (0.035, 0.15, 0.33), (sx * 0.722, -1.04, 1.245), trim, rot=(R(-14), 0, 0)))
        p.append(box(f"car_doorline_f_{sx}", (0.016, 0.012, 0.46), (sx * 0.853, 0.42, 0.72), trim))
        p.append(box(f"car_doorline_r_{sx}", (0.016, 0.012, 0.46), (sx * 0.853, -0.58, 0.72), trim))
        p.append(box(f"car_handle_f_{sx}", (0.03, 0.15, 0.032), (sx * 0.858, 0.28, 0.88), paint, bevel=0.012))
        p.append(box(f"car_handle_r_{sx}", (0.03, 0.15, 0.032), (sx * 0.858, -0.50, 0.88), paint, bevel=0.012))
        p.append(box(f"car_mirror_{sx}", (0.17, 0.10, 0.095), (sx * 0.895, 0.54, 1.09), paint, bevel=0.04))
        p.append(box(f"car_mirror_arm_{sx}", (0.10, 0.05, 0.04), (sx * 0.815, 0.54, 1.07), trim))
        p.append(box(f"car_sill_{sx}", (0.05, 1.98, 0.085), (sx * 0.85, -0.05, 0.385), trim, bevel=0.02))
        p.append(box(f"car_arch_f_{sx}", (0.05, 0.82, 0.36), (sx * 0.847, 1.22, 0.57), paint, bevel=0.10, segments=3))
        p.append(box(f"car_arch_r_{sx}", (0.05, 0.82, 0.36), (sx * 0.847, -1.19, 0.57), paint, bevel=0.10, segments=3))
    # sloped hatch glass + roof spoiler + wiper
    p.append(box("car_rear_glass", (1.24, 0.035, 0.72), (0, -1.505, 1.225), S["glass_dark"], rot=(R(-53), 0, 0), bevel=0.05, segments=3))
    p.append(box("car_rear_spoiler", (1.36, 0.28, 0.05), (0, -1.30, 1.478), paint, bevel=0.022))
    p.append(box("car_high_brake", (0.46, 0.035, 0.03), (0, -1.435, 1.462), S["tail_dim"], bevel=0.01))
    p.append(tube("car_rear_wiper", (-0.20, -1.725, 1.10), (0.12, -1.63, 1.235), 0.012, trim, vertices=8))
    # sloped windscreen
    p.append(box("car_front_glass", (1.27, 0.035, 0.585), (0, 0.61, 1.2325), S["glass_dark"], rot=(R(42), 0, 0), bevel=0.045, segments=3))
    # bumpers
    p.append(box("car_rear_bumper", (1.70, 0.22, 0.34), (0, -1.90, 0.48), bumper, bevel=0.11, segments=4))
    p.append(box("car_rear_diffuser", (1.28, 0.08, 0.11), (0, -2.0, 0.295), trim, bevel=0.035))
    p.append(box("car_front_bumper", (1.68, 0.22, 0.34), (0, 1.90, 0.48), bumper, bevel=0.11, segments=4))
    p.append(box("car_grille", (0.86, 0.05, 0.12), (0, 2.0, 0.635), trim))
    for sx in (-1, 1):
        p.append(box(f"car_headlamp_{sx}", (0.34, 0.06, 0.11), (sx * 0.585, 1.955, 0.845), S["head_off"], bevel=0.025))
    # plate recess + hatch shut line
    p.append(box("car_plate_recess", (0.58, 0.03, 0.18), (0, -2.005, 0.63), trim, bevel=0.015))
    p.append(box("car_hatch_shut", (1.36, 0.02, 0.022), (0, -1.898, 0.795), trim))
    for sx in (-1, 1):
        p.append(box(f"car_hatch_seam_{sx}", (0.014, 0.02, 0.24), (sx * 0.672, -1.885, 0.905), trim))
    # large angular two-tone wrap tail lamps (red outer + clear inner lens)
    left_mat = S["tail"] if tail_left_on else S["tail_dim"]
    for sx, tm in ((-1, left_mat), (1, S["tail_dim"])):
        p.append(box(f"car_tail_red_{sx}", (0.21, 0.075, 0.185), (sx * 0.665, -1.905, 0.925), tm, bevel=0.035, segments=3))
        p.append(box(f"car_tail_clear_{sx}", (0.145, 0.07, 0.165), (sx * 0.415, -1.902, 0.928), S["tail_clear"], bevel=0.03, segments=3))
        p.append(box(f"car_tail_wrap_{sx}", (0.06, 0.32, 0.17), (sx * 0.838, -1.745, 0.925), tm, bevel=0.03, segments=3))
        p.append(box(f"car_tail_wrap_clear_{sx}", (0.058, 0.055, 0.15), (sx * 0.839, -1.565, 0.925), S["tail_clear"], bevel=0.022, segments=2))
        p.append(box(f"car_tail_lip_{sx}", (0.36, 0.05, 0.03), (sx * 0.60, -1.905, 0.845), trim, bevel=0.01))
        p.append(box(f"car_reflector_{sx}", (0.20, 0.025, 0.045), (sx * 0.62, -2.008, 0.40), S["tail_dim"], bevel=0.01))
    # placeholder number plate (JH 09 CT 0001)
    plate = front_panel("car_plate", -0.235, 0.235, -0.062, 0.062, 0.0, S["plate"])
    place(plate, loc=(0, -2.022, 0.63), rot_z=0.0)
    p.append(plate)
    p.append(tube("car_aerial", (0, -1.21, 1.49), (0, -1.33, 1.82), 0.008, trim, vertices=6))
    p.append(cyl("car_exhaust_tip", 0.035, 0.13, (0.42, -2.03, 0.245), S["chrome"], rot=(R(90), 0, 0), vertices=10))
    return p


# ── trees, lamps, utility poles, scaffolding, litter ────────────────────────
def _card(name, w, h, loc, rz=0.0, rx=0.0, ry=0.0, mat_=None, uvs=((0, 0), (1, 0), (1, 1), (0, 1))):
    obj = quad(name, (-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2), mat_, uvs=uvs)
    obj.rotation_euler = Euler((rx, ry, rz), "XYZ")
    obj.location = loc
    return obj


def add_tree(parts, S, x, y, z=0.15, h=4.6, seed=1, canopy=1.0):
    rng = random.Random(seed)
    p = []
    trunk_h = h * 0.50
    p.append(cyl("tree_trunk", 0.145, trunk_h, (x, y, z + trunk_h / 2), S["trunk"], radius2=0.085, vertices=10))
    # root flare
    p.append(cyl("tree_root", 0.22, 0.18, (x, y, z + 0.09), S["trunk"], radius2=0.13, vertices=10))
    top = Vector((x, y, z + trunk_h))
    # main branches
    for k in range(5):
        a = rng.uniform(0, math.tau)
        l = rng.uniform(0.8, 1.4) * canopy
        tip = top + Vector((math.cos(a) * l, math.sin(a) * l, rng.uniform(0.6, 1.15) * canopy))
        p.append(tube(f"tree_branch_{k}", top - Vector((0, 0, 0.1)), tip, 0.05, S["trunk"], vertices=7))
    # dark inner mass blobs kept small, so the outline is carried by leaf cards rather than lumpy balls
    n_blobs = 5
    for k in range(n_blobs):
        a = k / n_blobs * math.tau + rng.uniform(-0.3, 0.3)
        rr = rng.uniform(0.10, 0.55) * canopy if k else 0.0
        cx = x + math.cos(a) * rr
        cy = y + math.sin(a) * rr * 0.8
        cz = z + trunk_h + rng.uniform(0.55, 1.05) * canopy
        rad = rng.uniform(0.42, 0.62) * canopy
        p.append(blob(f"tree_leafblob_{k}", (cx, cy, cz), (rad * 1.1, rad * 1.0, rad * 0.85),
                      S["foliage"] if k % 2 else S["foliage2"], seed=seed * 13 + k))
    # many alpha-cut leaf cards around the canopy for crisp, irregular leaf silhouettes
    for k in range(56):
        a = rng.uniform(0, math.tau)
        rr = min((abs(rng.gauss(0.0, 0.62)) + 0.12) * canopy, 1.55 * canopy)
        cx = x + math.cos(a) * rr
        cy = y + math.sin(a) * rr * 0.72 + rng.uniform(-0.25, 0.25)
        cz = z + trunk_h + rng.uniform(0.25, 1.65) * canopy
        sz = rng.uniform(0.55, 0.95) * canopy
        p.append(_card(f"tree_card_{k}", sz, sz, (cx, cy, cz), rz=rng.uniform(0, math.pi), rx=rng.uniform(-0.55, 0.55), mat_=S["leaf"]))
    parts.extend(p)


def add_lamp(parts, S, x, y, z=0.15, h=6.3, arm=1.4, side=1, color_e="#ffe6bd"):
    dm = S["darksteel"]
    emit = mat("SM_LampHeadEmit_" + color_e, "#ffe9c6", roughness=0.4, emission=color_e, emission_strength=7.0)
    p = []
    p.append(cyl("lamp_base", 0.16, 0.5, (x, y, z + 0.25), dm, radius2=0.10, vertices=12))
    p.append(cyl("lamp_pole", 0.072, h, (x, y, z + h / 2), dm, radius2=0.055, vertices=12))
    tip = (x + side * arm, y - 0.12, z + h + 0.22)
    p.append(tube("lamp_arm", (x, y, z + h - 0.1), (x + side * arm * 0.55, y - 0.05, z + h + 0.24), 0.042, dm, vertices=10))
    p.append(tube("lamp_arm2", (x + side * arm * 0.55, y - 0.05, z + h + 0.24), tip, 0.038, dm, vertices=10))
    p.append(box("lamp_head", (0.62, 0.28, 0.105), (tip[0] + side * 0.16, tip[1], tip[2] - 0.02), dm, bevel=0.035, segments=2))
    p.append(box("lamp_lens", (0.44, 0.20, 0.025), (tip[0] + side * 0.16, tip[1], tip[2] - 0.08), emit, bevel=0.01))
    parts.extend(p)
    return (tip[0] + side * 0.16, tip[1], tip[2] - 0.12)


def add_utility_pole(parts, S, x, y, z=0.15, h=8.6):
    conc = mat("SM_PoleConcrete", "#5b5f66", roughness=0.92)
    dm = S["darksteel"]
    p = []
    p.append(cyl("upole", 0.115, h, (x, y, z + h / 2), conc, radius2=0.085, vertices=12))
    for k, zz in enumerate((z + h - 0.35, z + h - 1.0)):
        p.append(box(f"upole_arm_{k}", (1.9, 0.09, 0.09), (x, y, zz), dm, bevel=0.015))
        for dx in (-0.85, -0.45, 0.45, 0.85):
            p.append(cyl(f"upole_ins_{k}_{dx}", 0.035, 0.13, (x + dx, y, zz + 0.11), S["chrome"], vertices=8))
    p.append(cyl("upole_transformer", 0.24, 0.62, (x + 0.33, y, z + h - 2.1), dm, vertices=14, bevel=0.03))
    p.append(box("upole_box", (0.34, 0.22, 0.46), (x - 0.05, y - 0.18, z + 2.3), mat("SM_PoleBox", "#3d434c", metallic=0.4, roughness=0.5), bevel=0.03))
    parts.extend(p)
    return (x, y, z + h - 0.2)


def add_scaffold(parts, S, x0, x1, y, z=0.15, levels=(2.0, 3.9, 5.8), top=6.6):
    dm = S["scaf"]
    plank = mat("SM_ScaffoldPlank", "#8a6f4a", roughness=0.85)
    p = []
    xs = []
    x = x0
    while x <= x1 + 1e-3:
        xs.append(x)
        p.append(tube(f"scaf_v_f_{x}", (x, y - 0.42, z), (x, y - 0.42, z + top), 0.028, dm, vertices=8))
        p.append(tube(f"scaf_v_b_{x}", (x, y + 0.42, z), (x, y + 0.42, z + top), 0.028, dm, vertices=8))
        for zz in levels:
            p.append(tube(f"scaf_cross_{x}_{zz}", (x, y - 0.42, z + zz), (x, y + 0.42, z + zz), 0.024, dm, vertices=6))
        x += 1.25
    for zz in levels:
        for yy in (y - 0.42, y + 0.42):
            p.append(tube(f"scaf_h_{yy}_{zz}", (x0, yy, z + zz), (x1, yy, z + zz), 0.026, dm, vertices=8))
        p.append(box(f"scaf_plank_{zz}", (x1 - x0 + 0.2, 0.5, 0.045), ((x0 + x1) / 2, y, z + zz + 0.045), plank, bevel=0.01))
    # diagonal braces (stay within the scaffold span)
    p.append(tube("scaf_diag_a", (x0, y - 0.44, z + 0.2), (x1, y - 0.44, z + levels[-1]), 0.022, dm, vertices=6))
    p.append(tube("scaf_diag_b", (x1, y - 0.44, z + levels[0]), (x0, y - 0.44, z + levels[-2]), 0.022, dm, vertices=6))
    parts.extend(p)


def add_litter(parts, rng, count=34, x0=-9.5, x1=9.5, y0=-13.0, y1=-4.7, z=0.004):
    mats = [mat("SM_Litter_Paper", "#b9b3a2", roughness=0.85), mat("SM_Litter_White", "#d8d6ce", roughness=0.7),
            mat("SM_Litter_Poly", "#3c4a5c", roughness=0.5)]
    for k in range(count):
        x = rng.uniform(x0, x1)
        y = rng.uniform(y0, y1)
        w = rng.uniform(0.05, 0.19)
        d = rng.uniform(0.04, 0.15)
        parts.append(box(f"litter_{k}", (w, d, 0.006), (x, y, z), mats[k % 3], rot=(0, 0, rng.uniform(0, 3.14))))
