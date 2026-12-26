"""Procedural gym equipment + props builders (original, brand-neutral, real-world metres).
All builders return lists of Blender mesh objects at LOCAL origin, floor z=0.
Front of most equipment faces -Y (user stands behind at -Y looking toward +Y).
"""
import bpy
import math
from mathutils import Vector, Euler
from t3lib import (box, plane, cyl, sphere, torus, tube, beam, text_mesh, mat, std_mats, hex_rgb)

R = math.radians


def _flat(items):
    out = []
    for it in items:
        if it is None:
            continue
        if isinstance(it, (list, tuple)):
            out.extend(_flat(it))
        else:
            out.append(it)
    return out


def xform(items, loc=(0, 0, 0), rot=(0, 0, 0)):
    objs = _flat([items])
    Rm = Euler(rot, "XYZ").to_matrix()
    L = Vector(loc)
    for o in objs:
        o.location = Rm @ Vector(o.location) + L
        o.rotation_euler = (Rm @ o.rotation_euler.to_matrix()).to_euler()
    return objs


# ── 1. Treadmill ────────────────────────────────────────────────────────────
def build_treadmill(m=None):
    m = m or std_mats()
    p = []
    # deck + running belt
    p.append(box("tm_deck", (0.86, 1.92, 0.13), (0, -0.03, 0.18), m["gunmetal"], bevel=0.035, segments=3))
    p.append(box("tm_belt", (0.56, 1.66, 0.026), (0, -0.07, 0.255), m["rubber"], bevel=0.008))
    p.append(box("tm_belt_seam", (0.014, 1.66, 0.004), (0.21, -0.07, 0.2695), m["ink"]))
    # side rails + aluminium trim
    for s in (-1, 1):
        p.append(box("tm_rail", (0.14, 1.80, 0.05), (s * 0.36, -0.05, 0.268), m["darksteel"], bevel=0.018, segments=3))
        p.append(box("tm_rail_inlay", (0.035, 1.50, 0.012), (s * 0.335, -0.05, 0.298), m["steel"], bevel=0.004))
        p.append(box("tm_side_skirt", (0.032, 1.70, 0.085), (s * 0.438, -0.05, 0.19), m["charcoal"], bevel=0.012))
        p.append(box("tm_foot", (0.14, 0.16, 0.035), (s * 0.34, -0.85, 0.018), m["rubber"], bevel=0.01))
        p.append(box("tm_foot_front", (0.14, 0.16, 0.035), (s * 0.34, 0.87, 0.018), m["rubber"], bevel=0.01))
    # roller ends
    p.append(cyl("tm_roller_rear", 0.052, 0.72, (0, -0.985, 0.222), m["ink"], rot=(0, R(90), 0), vertices=20))
    p.append(cyl("tm_roller_front", 0.058, 0.72, (0, 0.72, 0.24), m["ink"], rot=(0, R(90), 0), vertices=20))
    p.append(box("tm_rear_cover", (0.80, 0.08, 0.11), (0, -0.975, 0.185), m["darksteel"], bevel=0.03, segments=3))
    # motor hood (sculpted with stacked bevels)
    p.append(box("tm_hood", (0.79, 0.46, 0.20), (0, 0.84, 0.26), m["darksteel"], bevel=0.055, segments=4))
    p.append(box("tm_hood_top", (0.70, 0.33, 0.055), (0, 0.845, 0.36), m["charcoal"], bevel=0.025, segments=3))
    p.append(box("tm_hood_orange", (0.62, 0.024, 0.022), (0, 1.073, 0.295), m["orange"], bevel=0.006))
    for i in range(4):
        p.append(box("tm_vent", (0.48, 0.028, 0.014), (0, 0.975 - i * 0.045, 0.375), m["ink"], bevel=0.004))
    # uprights (slight sweep back)
    for s in (-1, 1):
        p.append(beam("tm_upright", (s * 0.365, 0.80, 0.32), (s * 0.38, 0.69, 1.20), 0.075, 0.095, m["gunmetal"], bevel=0.02, segments=3))
        p.append(beam("tm_upright_accent", (s * 0.365, 0.745, 0.46), (s * 0.376, 0.662, 1.05), 0.024, 0.022, m["orange"], bevel=0.004))
        p.append(box("tm_upright_foot", (0.14, 0.18, 0.11), (s * 0.365, 0.80, 0.30), m["charcoal"], bevel=0.035, segments=3))
        # handrails with dipped ends
        p.append(tube("tm_side_arm_a", (s * 0.375, 0.69, 1.12), (s * 0.435, 0.44, 1.14), 0.027, m["rubber"], vertices=14))
        p.append(tube("tm_side_arm_b", (s * 0.435, 0.44, 1.14), (s * 0.435, 0.05, 1.10), 0.027, m["rubber"], vertices=14))
        p.append(tube("tm_side_arm_c", (s * 0.435, 0.05, 1.10), (s * 0.39, -0.10, 1.075), 0.027, m["rubber"], vertices=14))
        p.append(sphere("tm_side_arm_joint", 0.036, (s * 0.435, 0.44, 1.14), m["darksteel"], segments=14, rings=8))
        p.append(cyl("tm_cup", 0.044, 0.115, (s * 0.35, 0.58, 1.01), m["rubber"], vertices=18, bevel=0.01))
        p.append(cyl("tm_cup_inner", 0.033, 0.118, (s * 0.35, 0.58, 1.013), m["ink"], vertices=18))
    # front handlebar + grip
    p.append(tube("tm_front_bar", (-0.33, 0.715, 1.235), (0.33, 0.715, 1.235), 0.025, m["gunmetal"], vertices=14))
    p.append(tube("tm_grip_center", (-0.16, 0.715, 1.235), (0.16, 0.715, 1.235), 0.030, m["rubber"], vertices=16))
    p.append(cyl("tm_pulse", 0.035, 0.18, (0, 0.715, 1.245), m["steel"], rot=(0, R(90), 0), vertices=18))
    # console group (tilted toward rider)
    c = []
    c.append(box("tm_console_body", (0.80, 0.105, 0.40), (0, 0, 0), m["charcoal"], bevel=0.04, segments=4))
    c.append(box("tm_console_top", (0.82, 0.12, 0.045), (0, 0.005, 0.205), m["ink"], bevel=0.018))
    c.append(box("tm_console_bezel", (0.60, 0.022, 0.285), (0, -0.052, 0.03), m["ink"], bevel=0.018))
    c.append(box("tm_screen", (0.55, 0.012, 0.24), (0, -0.064, 0.032), m["screen"], bevel=0.012))
    # screen UI
    c.append(box("tm_ui_top", (0.20, 0.004, 0.028), (-0.13, -0.072, 0.115), m["orange_emit"], bevel=0.003))
    c.append(box("tm_ui_bar_a", (0.34, 0.004, 0.016), (-0.02, -0.072, 0.075), m["steel"]))
    c.append(box("tm_ui_bar_b", (0.25, 0.004, 0.016), (-0.07, -0.072, 0.042), m["volt_emit"]))
    c.append(box("tm_ui_bar_c", (0.38, 0.004, 0.010), (0.0, -0.072, -0.015), m["cyan_emit"]))
    c.append(box("tm_ui_bar_d", (0.30, 0.004, 0.010), (-0.04, -0.072, -0.045), m["darksteel"]))
    c.append(box("tm_ui_block", (0.09, 0.004, 0.16), (0.185, -0.072, 0.055), m["gunmetal"], bevel=0.006))
    c.append(box("tm_ui_block_bar", (0.05, 0.004, 0.08), (0.185, -0.075, 0.06), m["orange"], bevel=0.004))
    # buttons + emergency stop + key
    for i in range(5):
        c.append(cyl("tm_btn", 0.013, 0.012, (-0.22 + i * 0.055, -0.062, -0.145), m["darksteel"] if i else m["volt"], rot=(R(90), 0, 0), vertices=12))
    c.append(cyl("tm_estop_base", 0.048, 0.03, (0.30, -0.06, -0.135), m["ink"], rot=(R(90), 0, 0), vertices=20))
    c.append(cyl("tm_estop", 0.038, 0.045, (0.30, -0.082, -0.135), m["red_body"], rot=(R(90), 0, 0), vertices=20, bevel=0.008))
    c.append(box("tm_tablet_lip", (0.56, 0.07, 0.028), (0, 0.055, 0.232), m["darksteel"], bevel=0.01))
    p.extend(xform(c, loc=(0, 0.685, 1.345), rot=(R(20), 0, 0)))
    # tablet/phone tray on top
    p.append(box("tm_tray", (0.44, 0.16, 0.018), (0, 0.62, 1.535), m["rubber"], rot=(R(20), 0, 0), bevel=0.012))
    p.append(box("tm_tray_lip", (0.44, 0.024, 0.045), (0, 0.545, 1.592), m["darksteel"], rot=(R(20), 0, 0), bevel=0.008))
    # subtle brand neutral badge on hood
    p.append(box("tm_badge", (0.16, 0.008, 0.04), (0, 1.076, 0.235), m["volt"], bevel=0.003))
    return p


# ── 2. Spin bike ────────────────────────────────────────────────────────────
def build_spin_bike(m=None):
    m = m or std_mats()
    p = []
    # stabiliser bars front & rear
    for y, tag in ((0.48, "front"), (-0.48, "rear")):
        p.append(cyl(f"sb_base_{tag}", 0.036, 0.64, (0, y, 0.065), m["darksteel"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
        for s in (-1, 1):
            p.append(cyl(f"sb_end_{tag}", 0.052, 0.035, (s * 0.325, y, 0.065), m["rubber"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
            p.append(box(f"sb_pad_{tag}", (0.11, 0.10, 0.035), (s * 0.275, y, 0.026), m["rubber"], bevel=0.012))
        p.append(cyl(f"sb_transport_{tag}", 0.045, 0.05, (0, y + (0.08 if y > 0 else -0.08), 0.05), m["ink"], rot=(0, R(90), 0), vertices=16))
    # red flywheel shroud (axis along X)
    p.append(cyl("sb_flywheel_body", 0.265, 0.135, (0, 0.45, 0.43), m["red_body"], rot=(0, R(90), 0), vertices=40, bevel=0.026, segments=3))
    p.append(cyl("sb_flywheel_fin", 0.225, 0.155, (0, 0.45, 0.43), m["red_dark"], rot=(0, R(90), 0), vertices=36, bevel=0.02))
    for s in (-1, 1):
        x = s * 0.081
        p.append(torus("sb_ring", 0.115, 0.022, (x, 0.45, 0.43), m["ink"], rot=(0, R(90), 0), major_segments=32, minor_segments=8))
        p.append(cyl("sb_hub", 0.058, 0.03, (x + s * 0.004, 0.45, 0.43), m["darksteel"], rot=(0, R(90), 0), vertices=24, bevel=0.007))
        p.append(cyl("sb_hub_cap", 0.022, 0.016, (x + s * 0.022, 0.45, 0.43), m["volt"], rot=(0, R(90), 0), vertices=16))
        # chevron accent decals on both sides
        for k in range(3):
            xx = s * 0.072
            yy = 0.39 + k * 0.055
            p.append(box("sb_chev_a", (0.006, 0.075, 0.022), (xx, yy + 0.01, 0.30 + k * 0.036), m["cream"] if s > 0 else m["ink"], rot=(R(25), 0, 0), bevel=0.004))
            p.append(box("sb_chev_b", (0.006, 0.075, 0.022), (xx, yy - 0.035, 0.30 + k * 0.036), m["cream"] if s > 0 else m["ink"], rot=(R(-25), 0, 0), bevel=0.004))
    # frame main members
    p.append(tube("sb_rear_arm", (0, -0.47, 0.075), (0, -0.22, 0.35), 0.04, m["gunmetal"], vertices=18))
    p.append(tube("sb_down_tube", (0, -0.02, 0.33), (0, 0.37, 0.57), 0.048, m["gunmetal"], vertices=18))
    p.append(tube("sb_down_tube_red", (0, 0.09, 0.405), (0, 0.31, 0.535), 0.056, m["red_dark"], vertices=18))
    p.append(tube("sb_seat_tube", (0, -0.02, 0.32), (0, -0.27, 0.93), 0.042, m["gunmetal"], vertices=18))
    p.append(tube("sb_head_tube", (0, 0.36, 0.57), (0, 0.46, 1.05), 0.046, m["gunmetal"], vertices=18))
    p.append(tube("sb_top_tube", (0, -0.17, 0.63), (0, 0.39, 0.73), 0.04, m["red_dark"], vertices=18))
    p.append(tube("sb_chain_stay", (0, -0.40, 0.20), (0, -0.03, 0.32), 0.034, m["gunmetal"], vertices=16))
    # fork plates around flywheel
    for s in (-1, 1):
        p.append(beam("sb_fork", (s * 0.085, 0.44, 0.12), (s * 0.085, 0.46, 0.40), 0.028, 0.075, m["gunmetal"], bevel=0.012))
    # crank + chain guard (right side +X)
    p.append(cyl("sb_bb", 0.06, 0.19, (0, -0.02, 0.33), m["ink"], rot=(0, R(90), 0), vertices=24, bevel=0.012))
    p.append(beam("sb_chain_guard", (0.105, -0.06, 0.34), (0.105, 0.31, 0.42), 0.028, 0.115, m["red_dark"], bevel=0.02, segments=3))
    p.append(box("sb_chain_badge", (0.012, 0.15, 0.045), (0.126, 0.13, 0.386), m["ink"], bevel=0.006))
    # crank arms right (+X) forward/down, left (-X) opposite
    p.append(beam("sb_crank_r", (0.135, -0.02, 0.33), (0.15, 0.115, 0.375), 0.03, 0.04, m["darksteel"], bevel=0.01))
    p.append(beam("sb_crank_l", (-0.135, -0.02, 0.33), (-0.15, -0.155, 0.285), 0.03, 0.04, m["darksteel"], bevel=0.01))
    # pedals with toe cages
    for sx, py, pz in ((1, 0.125, 0.375), (-1, -0.145, 0.285)):
        p.append(cyl("sb_pedal_axle", 0.018, 0.12, (sx * 0.215, py, pz), m["steel"], rot=(0, R(90), 0), vertices=12))
        p.append(box("sb_pedal", (0.115, 0.095, 0.028), (sx * 0.245, py, pz), m["ink"], bevel=0.012))
        p.append(box("sb_cage_a", (0.008, 0.095, 0.085), (sx * 0.29, py, pz + 0.03), m["red_body"], bevel=0.004))
        p.append(box("sb_cage_b", (0.008, 0.095, 0.085), (sx * 0.20, py, pz + 0.03), m["red_body"], bevel=0.004))
        p.append(box("sb_cage_top", (0.098, 0.095, 0.008), (sx * 0.245, py, pz + 0.074), m["red_body"], bevel=0.004))
        p.append(box("sb_cage_toe", (0.098, 0.014, 0.08), (sx * 0.245, py + 0.05, pz + 0.04), m["red_body"], bevel=0.004))
    # seat post + saddle
    p.append(tube("sb_seat_post", (0, -0.27, 0.91), (0, -0.32, 1.035), 0.022, m["steel"], vertices=16))
    p.append(cyl("sb_seat_knob", 0.042, 0.05, (0.065, -0.29, 0.95), m["orange"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
    p.append(sphere("sb_saddle", 0.115, (0, -0.335, 1.045), m["pad"], segments=24, rings=12, scale=(1.0, 1.85, 0.34)))
    p.append(sphere("sb_saddle_nose", 0.075, (0, -0.20, 1.043), m["pad"], segments=20, rings=10, scale=(0.72, 1.45, 0.42)))
    p.append(box("sb_saddle_shell", (0.16, 0.34, 0.028), (0, -0.30, 1.004), m["ink"], bevel=0.018))
    p.append(box("sb_saddle_groove", (0.016, 0.30, 0.006), (0, -0.29, 1.085), m["ink"], bevel=0.003))
    # handlebar + post
    p.append(tube("sb_bar_post", (0, 0.46, 1.04), (0, 0.48, 1.115), 0.028, m["steel"], vertices=16))
    p.append(cyl("sb_bar_knob", 0.04, 0.05, (0.06, 0.43, 0.90), m["orange"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
    bar = []
    bar.append(tube("sb_bar_center", (-0.25, 0.48, 1.115), (0.25, 0.48, 1.115), 0.024, m["gunmetal"], vertices=16))
    for s in (-1, 1):
        bar.append(tube("sb_bar_grip", (s * 0.25, 0.48, 1.115), (s * 0.27, 0.56, 1.15), 0.027, m["rubber"], vertices=16))
        bar.append(tube("sb_bar_horn", (s * 0.27, 0.56, 1.15), (s * 0.22, 0.64, 1.175), 0.027, m["rubber"], vertices=16))
        bar.append(sphere("sb_bar_joint", 0.033, (s * 0.27, 0.56, 1.15), m["darksteel"], segments=14, rings=8))
    bar.append(tube("sb_bar_loop_a", (-0.065, 0.48, 1.115), (-0.065, 0.61, 1.15), 0.022, m["darksteel"], vertices=14))
    bar.append(tube("sb_bar_loop_top", (-0.065, 0.61, 1.15), (0.065, 0.61, 1.15), 0.022, m["rubber"], vertices=14))
    bar.append(tube("sb_bar_loop_b", (0.065, 0.61, 1.15), (0.065, 0.48, 1.115), 0.022, m["darksteel"], vertices=14))
    p.extend(bar)
    # console pod
    c = []
    c.append(box("sb_console", (0.19, 0.07, 0.12), (0, 0, 0), m["ink"], bevel=0.025, segments=3))
    c.append(box("sb_console_screen", (0.145, 0.012, 0.075), (0, -0.038, 0.012), m["screen"], bevel=0.008))
    c.append(box("sb_console_ui", (0.075, 0.004, 0.018), (-0.02, -0.046, 0.02), m["orange_emit"], bevel=0.002))
    c.append(box("sb_console_ui2", (0.09, 0.004, 0.01), (-0.01, -0.046, -0.005), m["volt_emit"]))
    c.append(cyl("sb_console_btn", 0.015, 0.012, (0.072, -0.042, -0.032), m["red_body"], rot=(R(90), 0, 0), vertices=14))
    p.extend(xform(c, loc=(0, 0.625, 1.185), rot=(R(38), 0, 0)))
    # resistance knob on top tube
    p.append(cyl("sb_res_knob", 0.038, 0.055, (0, 0.14, 0.72), m["red_body"], vertices=20, bevel=0.01))
    p.append(cyl("sb_res_stem", 0.014, 0.08, (0, 0.14, 0.68), m["steel"], vertices=14))
    # water bottle
    p.append(cyl("sb_bottle", 0.036, 0.19, (0.0, 0.21, 0.58), m["ink"], rot=(R(-32), 0, 0), vertices=18, bevel=0.012))
    p.append(cyl("sb_bottle_cap", 0.03, 0.035, (0.0, 0.27, 0.676), m["volt"], rot=(R(-32), 0, 0), vertices=18, bevel=0.008))
    return p


# ── 3. Rower ────────────────────────────────────────────────────────────────
def build_rower(m=None):
    m = m or std_mats()
    p = []
    # monorail
    p.append(box("rw_rail", (0.115, 2.08, 0.075), (0, -0.02, 0.245), m["steel"], bevel=0.02, segments=3))
    p.append(box("rw_rail_groove", (0.038, 1.96, 0.012), (0, -0.05, 0.286), m["ink"], bevel=0.004))
    p.append(box("rw_rail_cap", (0.13, 0.07, 0.09), (0, -1.06, 0.245), m["ink"], bevel=0.022))
    p.append(box("rw_rail_cap_front", (0.16, 0.16, 0.06), (0, 0.86, 0.21), m["gunmetal"], bevel=0.02))
    # rear stabilizer + legs
    p.append(cyl("rw_rear_bar", 0.034, 0.66, (0, -0.88, 0.06), m["darksteel"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
    for s in (-1, 1):
        p.append(cyl("rw_rear_cap", 0.05, 0.035, (s * 0.34, -0.88, 0.06), m["rubber"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
        p.append(beam("rw_rear_leg", (s * 0.25, -0.88, 0.065), (s * 0.05, -0.84, 0.24), 0.055, 0.075, m["gunmetal"], bevel=0.015))
    p.append(box("rw_rear_track", (0.13, 0.26, 0.04), (0, -0.84, 0.075), m["gunmetal"], bevel=0.014))
    # front stabilizer + legs
    p.append(cyl("rw_front_bar", 0.036, 0.68, (0, 0.88, 0.06), m["darksteel"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
    for s in (-1, 1):
        p.append(cyl("rw_front_cap", 0.052, 0.035, (s * 0.35, 0.88, 0.06), m["rubber"], rot=(0, R(90), 0), vertices=18, bevel=0.01))
        p.append(beam("rw_front_leg", (s * 0.27, 0.88, 0.07), (s * 0.135, 0.91, 0.44), 0.06, 0.085, m["gunmetal"], bevel=0.018, segments=3))
    # flywheel housing (white ring, dark mesh centre)
    p.append(cyl("rw_fly_body", 0.335, 0.225, (0, 0.925, 0.43), m["offwhite"], rot=(0, R(90), 0), vertices=44, bevel=0.03, segments=3))
    p.append(cyl("rw_fly_ring", 0.285, 0.245, (0, 0.925, 0.43), m["white"], rot=(0, R(90), 0), vertices=40, bevel=0.02))
    for s in (-1, 1):
        x = s * 0.128
        p.append(cyl("rw_fly_mesh", 0.225, 0.022, (x, 0.925, 0.43), m["ink"], rot=(0, R(90), 0), vertices=40, bevel=0.008))
        p.append(cyl("rw_fly_hub", 0.08, 0.05, (x + s * 0.01, 0.925, 0.43), m["darksteel"], rot=(0, R(90), 0), vertices=28, bevel=0.012))
        p.append(cyl("rw_fly_hubcap", 0.034, 0.02, (x + s * 0.038, 0.925, 0.43), m["steel"], rot=(0, R(90), 0), vertices=20, bevel=0.006))
        for k in range(6):
            a = math.radians(k * 60 + 15)
            p.append(beam("rw_fly_vent", (x + s * 0.016, 0.925 + math.cos(a) * 0.12, 0.43 + math.sin(a) * 0.12),
                          (x + s * 0.016, 0.925 + math.cos(a) * 0.205, 0.43 + math.sin(a) * 0.205), 0.018, 0.026, m["charcoal"], bevel=0.005))
    # damper lever + cage
    p.append(box("rw_damper_base", (0.10, 0.16, 0.05), (0.135, 0.83, 0.70), m["ink"], rot=(0, 0, R(-12)), bevel=0.014))
    p.append(tube("rw_damper_lever", (0.15, 0.83, 0.70), (0.24, 0.79, 0.79), 0.016, m["orange"], vertices=12))
    p.append(sphere("rw_damper_knob", 0.036, (0.245, 0.788, 0.795), m["orange"], segments=16, rings=8))
    # chain/cord + handle
    p.append(tube("rw_cord_a", (0, 0.88, 0.73), (0, 0.48, 0.66), 0.007, m["ink"], vertices=8))
    p.append(tube("rw_cord_b", (0, 0.48, 0.66), (0, 0.355, 0.635), 0.007, m["ink"], vertices=8))
    p.append(tube("rw_handle", (-0.22, 0.35, 0.635), (0.22, 0.35, 0.635), 0.024, m["rubber"], vertices=16))
    p.append(tube("rw_grip_a", (-0.22, 0.35, 0.635), (-0.29, 0.295, 0.61), 0.028, m["rubber"], vertices=16))
    p.append(tube("rw_grip_b", (0.22, 0.35, 0.635), (0.29, 0.295, 0.61), 0.028, m["rubber"], vertices=16))
    p.append(tube("rw_grip_center", (-0.07, 0.35, 0.635), (0.07, 0.35, 0.635), 0.028, m["orange"], vertices=16))
    p.append(box("rw_handle_hook", (0.06, 0.07, 0.10), (0, 0.43, 0.32), m["darksteel"], bevel=0.015))
    # footrests (angled flex plates with straps)
    for s in (-1, 1):
        f = []
        f.append(box("rw_footplate", (0.125, 0.235, 0.026), (0, 0, 0), m["ink"], bevel=0.014, segments=3))
        f.append(box("rw_heelcup", (0.14, 0.055, 0.085), (0, -0.095, 0.04), m["gunmetal"], bevel=0.016))
        f.append(box("rw_strap", (0.14, 0.035, 0.014), (0, 0.015, 0.091), m["volt"], bevel=0.005))
        f.append(box("rw_strap_side", (0.014, 0.04, 0.09), (0.067, 0.015, 0.052), m["volt"], bevel=0.004))
        f.append(box("rw_strap_side2", (0.014, 0.04, 0.09), (-0.067, 0.015, 0.052), m["volt"], bevel=0.004))
        p.extend(xform(f, loc=(s * 0.145, 0.665, 0.365), rot=(R(52), 0, s * R(-7))))
    # seat + carriage
    p.append(box("rw_seat_base", (0.13, 0.24, 0.055), (0, -0.36, 0.315), m["gunmetal"], bevel=0.016))
    p.append(cyl("rw_seat_rollers", 0.03, 0.15, (0, -0.25, 0.285), m["rubber"], rot=(0, R(90), 0), vertices=14))
    p.append(cyl("rw_seat_rollers2", 0.03, 0.15, (0, -0.47, 0.285), m["rubber"], rot=(0, R(90), 0), vertices=14))
    p.append(box("rw_seat_pad", (0.27, 0.235, 0.062), (0, -0.36, 0.375), m["pad"], bevel=0.035, segments=4))
    p.append(box("rw_seat_groove", (0.022, 0.20, 0.006), (0, -0.36, 0.408), m["ink"], bevel=0.003))
    # performance monitor on arm
    p.append(tube("rw_mon_arm", (0, 0.96, 0.72), (0, 1.025, 0.85), 0.018, m["darksteel"], vertices=14))
    p.append(sphere("rw_mon_joint", 0.035, (0, 1.025, 0.85), m["gunmetal"], segments=14, rings=8))
    c = []
    c.append(box("rw_monitor", (0.27, 0.055, 0.17), (0, 0, 0), m["ink"], bevel=0.028, segments=3))
    c.append(box("rw_monitor_bezel", (0.225, 0.02, 0.125), (0, -0.03, 0.012), m["gunmetal"], bevel=0.012))
    c.append(box("rw_monitor_screen", (0.20, 0.012, 0.105), (0, -0.041, 0.012), m["screen"], bevel=0.008))
    c.append(box("rw_mon_ui_a", (0.11, 0.004, 0.02), (-0.035, -0.049, 0.042), m["volt_emit"]))
    c.append(box("rw_mon_ui_b", (0.15, 0.004, 0.012), (-0.015, -0.049, 0.012), m["orange_emit"]))
    c.append(box("rw_mon_ui_c", (0.085, 0.004, 0.012), (-0.055, -0.049, -0.016), m["steel"]))
    c.append(cyl("rw_mon_btn", 0.017, 0.014, (0.09, -0.043, -0.036), m["orange"], rot=(R(90), 0, 0), vertices=14))
    p.extend(xform(c, loc=(0, 1.04, 0.925), rot=(R(26), 0, 0)))
    # rear accent
    p.append(box("rw_accent", (0.10, 0.11, 0.012), (0, -1.015, 0.29), m["volt"], bevel=0.004))
    return p


# ── 4. Bench + dumbbell rack ────────────────────────────────────────────────
def _dumbbell(x, y, z, r, m, accent="orange"):
    parts = []
    for sy in (-1, 1):
        hy = y + sy * (0.10 + r * 0.45)
        parts.append(cyl("db_head", r, 0.13, (x, hy, z), m["rubber"], rot=(R(90), 0, 0), vertices=6, bevel=r * 0.14, segments=2, smooth=False))
        parts.append(cyl("db_collar", r * 0.72, 0.026, (x, y + sy * 0.115, z), m["darksteel"], rot=(R(90), 0, 0), vertices=18, bevel=0.005))
        parts.append(cyl("db_band", r * 0.42, 0.02, (x, y + sy * 0.083, z), m[accent], rot=(R(90), 0, 0), vertices=18))
    parts.append(cyl("db_handle", 0.024, 0.23, (x, y, z), m["steel"], rot=(R(90), 0, 0), vertices=18, bevel=0.006))
    parts.append(cyl("db_knurl", 0.026, 0.10, (x, y, z), m["darksteel"], rot=(R(90), 0, 0), vertices=18))
    return parts


def build_bench_and_rack(m=None):
    m = m or std_mats()
    p = []
    # ── two-tier dumbbell rack (rear, y>0) ──
    rx = 0.86
    for s in (-1, 1):
        # side frames
        p.append(box("rk_base", (0.075, 0.78, 0.06), (s * rx, 0.62, 0.035), m["gunmetal"], bevel=0.015))
        p.append(beam("rk_post_rear", (s * rx, 0.90, 0.05), (s * rx, 0.86, 1.10), 0.065, 0.075, m["gunmetal"], bevel=0.016))
        p.append(beam("rk_post_front", (s * rx, 0.30, 0.05), (s * rx, 0.56, 1.10), 0.065, 0.075, m["gunmetal"], bevel=0.016))
        p.append(beam("rk_top_rail", (s * rx, 0.30, 1.08), (s * rx, 0.90, 1.08), 0.065, 0.065, m["gunmetal"], bevel=0.016))
        p.append(cyl("rk_pivot", 0.052, 0.085, (s * (rx + 0.035), 0.86, 0.40), m["orange"], rot=(0, R(90), 0), vertices=20, bevel=0.012))
        p.append(box("rk_cap", (0.07, 0.09, 0.05), (s * rx, 0.29, 1.11), m["orange"], bevel=0.012))
        for y in (0.36, 0.86):
            p.append(box("rk_foot", (0.10, 0.12, 0.03), (s * rx, y, 0.015), m["rubber"], bevel=0.012))
    # trays
    for z, y in ((0.395, 0.55), (0.765, 0.67)):
        p.append(box("rk_tray", (1.74, 0.46, 0.045), (0, y, z - 0.0225), m["charcoal"], bevel=0.012))
        p.append(box("rk_lip", (1.76, 0.035, 0.085), (0, y - 0.235, z + 0.02), m["gunmetal"], bevel=0.012))
        p.append(box("rk_lip_stripe", (1.68, 0.012, 0.02), (0, y - 0.256, z + 0.036), m["orange"], bevel=0.004))
        p.append(box("rk_tray_back", (1.74, 0.025, 0.06), (0, y + 0.22, z + 0.015), m["gunmetal"], bevel=0.008))
    # cross braces
    p.append(box("rk_cross_low", (1.72, 0.055, 0.055), (0, 0.88, 0.20), m["darksteel"], bevel=0.012))
    p.append(box("rk_cross_mid", (1.72, 0.05, 0.05), (0, 0.88, 0.58), m["darksteel"], bevel=0.012))
    p.append(box("rk_brand_plate", (0.42, 0.014, 0.11), (0, 0.245, 1.05), m["ink"], rot=(R(-8), 0, 0), bevel=0.014))
    p.append(box("rk_brand_stripe", (0.26, 0.008, 0.02), (0, 0.236, 1.055), m["volt"], rot=(R(-8), 0, 0), bevel=0.004))
    # dumbbells: 6 per tier = 3 pairs
    xs = [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]
    lower_r = [0.085, 0.085, 0.098, 0.098, 0.073, 0.073]
    upper_r = [0.092, 0.092, 0.105, 0.105, 0.080, 0.080]
    for i, x in enumerate(xs):
        p.extend(_dumbbell(x, 0.555, 0.395 + lower_r[i], lower_r[i], m, "orange"))
        p.extend(_dumbbell(x, 0.675, 0.765 + upper_r[i], upper_r[i], m, "volt"))
    # ── flat utility bench (front, y<0) ──
    by = -0.52
    for s in (-1, 1):
        bx = s * 0.42
        p.append(box("bn_foot_bar", (0.07, 0.52, 0.065), (bx, by, 0.04), m["gunmetal"], bevel=0.016))
        for dy in (-0.21, 0.21):
            p.append(box("bn_foot_cap", (0.11, 0.075, 0.045), (bx, by + dy, 0.024), m["rubber"], bevel=0.014))
        p.append(beam("bn_leg_front", (bx, by + 0.20, 0.06), (bx, by + 0.16, 0.415), 0.06, 0.075, m["darksteel"], bevel=0.016))
        p.append(beam("bn_leg_rear", (bx, by - 0.20, 0.06), (bx, by - 0.16, 0.415), 0.06, 0.075, m["darksteel"], bevel=0.016))
        p.append(cyl("bn_pivot", 0.035, 0.09, (bx + s * 0.035, by, 0.19), m["orange"], rot=(0, R(90), 0), vertices=18, bevel=0.008))
    p.append(box("bn_spine", (0.94, 0.085, 0.085), (0, by, 0.20), m["gunmetal"], bevel=0.02))
    p.append(box("bn_top_rail", (1.0, 0.24, 0.045), (0, by, 0.408), m["darksteel"], bevel=0.012))
    p.append(box("bn_pad_a", (0.60, 0.35, 0.085), (-0.307, by, 0.462), m["pad"], bevel=0.036, segments=4))
    p.append(box("bn_pad_b", (0.60, 0.35, 0.085), (0.307, by, 0.462), m["pad"], bevel=0.036, segments=4))
    p.append(box("bn_pad_seam", (0.012, 0.35, 0.006), (0, by, 0.506), m["ink"], bevel=0.003))
    p.append(box("bn_pad_badge", (0.18, 0.055, 0.008), (0, by - 0.13, 0.508), m["charcoal"], bevel=0.004))
    p.append(box("bn_pad_badge_stripe", (0.11, 0.012, 0.004), (0, by - 0.13, 0.513), m["volt"]))
    p.append(box("bn_handle", (0.28, 0.035, 0.03), (0.61, by, 0.36), m["orange"], bevel=0.014))
    return p


# ── 5. Squat / power rack with barbell, plates, bench ───────────────────────
def _bumper_plate(x, z, y, radius, m, accent="volt"):
    parts = []
    parts.append(cyl("pl_plate", radius, 0.052, (x, y, z), m["black_matte"], rot=(0, R(90), 0), vertices=40, bevel=0.014, segments=2))
    parts.append(cyl("pl_plate_face", radius * 0.82, 0.012, (x + (0.028 if x > 0 else -0.028), y, z), m["charcoal"], rot=(0, R(90), 0), vertices=36, bevel=0.004))
    parts.append(torus("pl_ring", radius * 0.87, 0.012, (x + (0.026 if x > 0 else -0.026), y, z), m[accent], rot=(0, R(90), 0), major_segments=36, minor_segments=8))
    parts.append(torus("pl_ring_inner", radius * 0.46, 0.008, (x + (0.036 if x > 0 else -0.036), y, z), m["steel"], rot=(0, R(90), 0), major_segments=28, minor_segments=6))
    parts.append(cyl("pl_hub", radius * 0.20, 0.068, (x, y, z), m["steel"], rot=(0, R(90), 0), vertices=24, bevel=0.008))
    return parts


def build_squat_rack(m=None):
    m = m or std_mats()
    p = []
    half_x, half_y, height = 0.64, 0.62, 2.36
    post_w = 0.085
    # posts
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * half_x, sy * half_y
            p.append(box("sq_post", (post_w, post_w, height), (x, y, height / 2), m["ink"], bevel=0.014))
            p.append(box("sq_footplate", (0.16, 0.16, 0.028), (x, y, 0.014), m["gunmetal"], bevel=0.01))
            p.append(box("sq_top_cap", (0.095, 0.095, 0.04), (x, y, height + 0.012), m["orange"], bevel=0.008))
            # bolt holes / pegs on front posts
            if sy < 0:
                for i in range(9):
                    z = 0.28 + i * 0.22
                    p.append(cyl("sq_bolt", 0.018, 0.016, (x, y - post_w / 2 - 0.004, z), m["gunmetal"], rot=(R(90), 0, 0), vertices=14, bevel=0.004))
                p.append(cyl("sq_bolt_fill", 0.010, 0.018, (x, y - post_w / 2 - 0.006, 0.50), m["darksteel"], rot=(R(90), 0, 0), vertices=12))
    # base frame + crossmembers
    for sy in (-1, 1):
        p.append(box("sq_cross_base", (1.28 + post_w, 0.085, 0.085), (0, sy * half_y, 0.055), m["gunmetal"], bevel=0.014))
        p.append(box("sq_cross_top", (1.28 + post_w, 0.075, 0.075), (0, sy * half_y, height - 0.07), m["ink"], bevel=0.014))
    for sx in (-1, 1):
        p.append(box("sq_side_base", (0.085, 1.24 + post_w, 0.085), (sx * half_x, 0, 0.055), m["ink"], bevel=0.014))
        p.append(box("sq_side_top", (0.075, 1.24 + post_w, 0.075), (sx * half_x, 0, height - 0.07), m["ink"], bevel=0.014))
    # rear cross brace + band pegs
    p.append(box("sq_rear_brace", (1.20, 0.055, 0.075), (0, half_y, 0.34), m["gunmetal"], bevel=0.012))
    p.append(box("sq_rear_brace2", (1.20, 0.055, 0.075), (0, half_y, 1.10), m["gunmetal"], bevel=0.012))
    for sx in (-1, 1):
        p.append(cyl("sq_band_peg", 0.022, 0.18, (sx * (half_x - 0.20), half_y + 0.03, 0.055), m["orange"], rot=(0, 0, R(90)), vertices=14, bevel=0.006))
        p.append(cyl("sq_band_peg_tip", 0.032, 0.035, (sx * (half_x - 0.115), half_y + 0.03, 0.055), m["volt"], rot=(0, 0, R(90)), vertices=14))
    # J-hooks inside front posts at z=1.42, bar y=-0.40
    bar_y, bar_z = -0.40, 1.42
    for sx in (-1, 1):
        x = sx * half_x
        p.append(box("sq_jbase", (0.12, 0.042, 0.18), (x, -half_y + post_w / 2 + 0.024, 1.36), m["darksteel"], bevel=0.008))
        p.append(box("sq_jarm", (0.11, 0.21, 0.045), (x, -half_y + 0.16, 1.365), m["darksteel"], bevel=0.01))
        p.append(box("sq_jlip", (0.11, 0.045, 0.105), (x, bar_y - 0.065, 1.41), m["darksteel"], bevel=0.01))
        p.append(box("sq_jpad", (0.125, 0.06, 0.02), (x, bar_y - 0.012, 1.393), m["orange"], bevel=0.006))
        # safety spotter arms
        p.append(beam("sq_safety_arm", (x, -half_y + 0.06, 0.86), (x, -0.06, 0.86), 0.065, 0.07, m["darksteel"], bevel=0.014))
        p.append(box("sq_safety_pad", (0.10, 0.62, 0.028), (x, -0.33, 0.906), m["rubber"], bevel=0.01))
        p.append(box("sq_safety_tip", (0.085, 0.04, 0.075), (x, -0.045, 0.862), m["orange"], bevel=0.01))
    # pull-up multi-grip bars
    p.append(tube("sq_pullup_front", (-half_x, -0.26, 2.23), (half_x, -0.26, 2.23), 0.022, m["steel"], vertices=16))
    p.append(tube("sq_pullup_rear", (-half_x, 0.26, 2.23), (half_x, 0.26, 2.23), 0.022, m["steel"], vertices=16))
    for sx in (-1, 1):
        p.append(tube("sq_pullup_arm_f", (sx * half_x, -half_y, 2.15), (sx * half_x, -0.26, 2.23), 0.022, m["darksteel"], vertices=14))
        p.append(tube("sq_pullup_arm_rear", (sx * half_x, half_y, 2.15), (sx * half_x, 0.26, 2.23), 0.022, m["darksteel"], vertices=14))
    p.append(tube("sq_pullup_far", (-half_x, -half_y, 2.20), (half_x, -half_y, 2.20), 0.022, m["darksteel"], vertices=16))
    for gx in (-0.30, 0.0, 0.30):
        p.append(cyl("sq_grip", 0.030, 0.16, (gx, -0.26, 2.23), m["orange"] if gx == 0 else m["rubber"], rot=(0, R(90), 0), vertices=16, bevel=0.006))
    # barbell (resting in J-hooks)
    p.append(cyl("sq_bar", 0.016, 2.02, (0, bar_y, bar_z), m["steel"], rot=(0, R(90), 0), vertices=20, bevel=0.003))
    p.append(cyl("sq_bar_knurl", 0.018, 1.28, (0, bar_y, bar_z), m["darksteel"], rot=(0, R(90), 0), vertices=20))
    for sx in (-1, 1):
        p.append(cyl("sq_sleeve", 0.026, 0.33, (sx * 0.84, bar_y, bar_z), m["darksteel"], rot=(0, R(90), 0), vertices=20, bevel=0.004))
        p.append(cyl("sq_collar", 0.052, 0.05, (sx * 0.695, bar_y, bar_z), m["steel"], rot=(0, R(90), 0), vertices=24, bevel=0.008))
        p.append(cyl("sq_sleeve_cap", 0.030, 0.025, (sx * 1.012, bar_y, bar_z), m["steel"], rot=(0, R(90), 0), vertices=18, bevel=0.005))
    # plates on bar: 2x 20kg (volt) + 1x 15kg (orange) each side
    for sx in (-1, 1):
        p.extend(_bumper_plate(sx * 0.745, bar_z, bar_y, 0.225, m, "volt"))
        p.extend(_bumper_plate(sx * 0.798, bar_z, bar_y, 0.225, m, "orange"))
        p.extend(_bumper_plate(sx * 0.851, bar_z, bar_y, 0.195, m, "blue_emit" if False else "cyan_emit"))
        p.append(cyl("sq_plate_clamp", 0.04, 0.045, (sx * 0.892, bar_y, bar_z), m["steel"], rot=(0, R(90), 0), vertices=20, bevel=0.008))
        p.append(cyl("sq_plate_clamp_lock", 0.015, 0.075, (sx * 0.892, bar_y, bar_z), m["orange"], rot=(0, R(90), 0), vertices=14))
    # storage pegs + stored plates on rear posts sides
    for sx in (-1, 1):
        for z in (0.47, 0.86):
            p.append(cyl("sq_storage_peg", 0.024, 0.26, (sx * (half_x + 0.15), half_y, z), m["darksteel"], rot=(0, R(90), 0), vertices=18, bevel=0.006))
            p.append(cyl("sq_storage_cap", 0.034, 0.03, (sx * (half_x + 0.29), half_y, z), m["orange"], rot=(0, R(90), 0), vertices=18, bevel=0.006))
            if z < 0.6:
                for off in (0.10, 0.15):
                    xx = sx * (half_x + off)
                    p.append(cyl("sq_stored_plate", 0.225 if off == 0.10 else 0.195, 0.046, (xx, half_y, z), m["black_matte"], rot=(0, R(90), 0), vertices=36, bevel=0.012, segments=2))
                    p.append(torus("sq_stored_ring", 0.20 if off == 0.10 else 0.172, 0.011, (xx + sx * 0.025, half_y, z), m["volt"] if off == 0.10 else m["cyan_emit"], rot=(0, R(90), 0), major_segments=32, minor_segments=8))
    # bench inside rack (pad top z~0.46)
    p.append(box("sq_bn_spine", (0.10, 1.16, 0.085), (0, 0.05, 0.21), m["gunmetal"], bevel=0.016))
    for y in (-0.38, 0.46):
        p.append(box("sq_bn_foot", (0.50, 0.07, 0.06), (0, y, 0.04), m["ink"], bevel=0.014))
        for sx in (-1, 1):
            p.append(beam("sq_bn_leg", (sx * 0.20, y, 0.06), (sx * 0.12, y, 0.40), 0.055, 0.065, m["darksteel"], bevel=0.014))
    p.append(box("sq_bn_toprail", (0.22, 1.05, 0.045), (0, 0.04, 0.41), m["darksteel"], bevel=0.012))
    p.append(box("sq_bn_pad", (0.34, 1.22, 0.085), (0, -0.02, 0.462), m["pad"], bevel=0.036, segments=4))
    p.append(box("sq_bn_pad_head", (0.30, 0.24, 0.08), (0, 0.51, 0.46), m["pad"], bevel=0.03, segments=3))
    p.append(box("sq_bn_badge", (0.14, 0.05, 0.006), (0, -0.02, 0.507), m["charcoal"], bevel=0.003))
    p.append(box("sq_bn_badge_line", (0.09, 0.012, 0.004), (0, -0.02, 0.511), m["volt"]))
    return p


# ── 6. Functional trainer / selectorised cable station ──────────────────────
def build_cable_machine(m=None):
    m = m or std_mats()
    p = []
    hx = 0.68
    # frame towers + bases
    for s in (-1, 1):
        x = s * hx
        p.append(box("cm_base", (0.34, 1.06, 0.085), (x, 0.10, 0.045), m["gunmetal"], bevel=0.02))
        for fy in (-0.34, 0.56):
            p.append(box("cm_base_foot", (0.38, 0.10, 0.035), (x, fy, 0.028), m["rubber"], bevel=0.014))
        # rear/front uprights
        p.append(box("cm_upright_rear", (0.095, 0.095, 2.12), (x, 0.54, 1.06), m["ink"], bevel=0.016))
        p.append(box("cm_upright_front", (0.075, 0.075, 2.02), (x, 0.24, 1.01), m["gunmetal"], bevel=0.014))
        p.append(box("cm_top_beam", (0.085, 0.42, 0.085), (x, 0.39, 2.10), m["ink"], bevel=0.014))
        p.append(box("cm_mid_beam", (0.075, 0.36, 0.06), (x, 0.39, 0.28), m["gunmetal"], bevel=0.012))
        p.append(cyl("cm_top_pulley", 0.085, 0.04, (x, 0.25, 1.97), m["steel"], rot=(0, R(90), 0), vertices=28, bevel=0.01))
        p.append(cyl("cm_top_pulley_inner", 0.055, 0.05, (x, 0.25, 1.97), m["gunmetal"], rot=(0, R(90), 0), vertices=24, bevel=0.006))
        p.append(cyl("cm_low_pulley", 0.075, 0.04, (x, 0.13, 0.42), m["steel"], rot=(0, R(90), 0), vertices=28, bevel=0.01))
        p.append(cyl("cm_low_pulley_inner", 0.045, 0.05, (x, 0.13, 0.42), m["gunmetal"], rot=(0, R(90), 0), vertices=24, bevel=0.006))
        # adjustment track on upright front
        p.append(box("cm_track", (0.032, 0.022, 1.26), (x, 0.195, 1.17), m["steel"], bevel=0.006))
        for i in range(9):
            p.append(cyl("cm_track_hole", 0.015, 0.026, (x, 0.182, 0.60 + i * 0.14), m["ink"], rot=(R(90), 0, 0), vertices=12))
        # weight stack tower: guide rods, plates, shroud partially open
        stack_x = x
        stack_y = 0.38
        for sx in (-1, 1):
            p.append(cyl("cm_guide_rod", 0.016, 1.76, (stack_x + sx * 0.075, stack_y, 1.08), m["steel"], vertices=14))
        p.append(box("cm_stack_cover_back", (0.27, 0.055, 1.42), (stack_x, stack_y + 0.115, 1.00), m["charcoal"], bevel=0.02))
        for i in range(15):
            z = 0.34 + i * 0.052
            p.append(box("cm_stack_plate", (0.245, 0.185, 0.044), (stack_x, stack_y, z), m["black_matte"], bevel=0.012))
            p.append(cyl("cm_stack_pin_hole", 0.010, 0.01, (stack_x + 0.123, stack_y, z + 0.01), m["steel"], rot=(0, R(90), 0), vertices=10))
        # top plate slightly raised (selector at 8)
        p.append(box("cm_stack_top", (0.25, 0.19, 0.055), (stack_x, stack_y, 0.34 + 15 * 0.052 + 0.03), m["darksteel"], bevel=0.014))
        p.append(cyl("cm_selector_pin", 0.018, 0.085, (stack_x + 0.15, stack_y, 0.34 + 11 * 0.052 + 0.022), m["volt"], rot=(0, R(90), 0), vertices=14, bevel=0.006))
        p.append(sphere("cm_selector_knob", 0.028, (stack_x + 0.196, stack_y, 0.34 + 11 * 0.052 + 0.022), m["orange"], segments=14, rings=8))
        # cable runs (taut thin cylinders) from top pulley down to handle and from top to stack
        p.append(tube("cm_cable_stack", (stack_x, stack_y, 0.34 + 15 * 0.052 + 0.06), (stack_x, 0.30, 2.03), 0.006, m["darksteel"], vertices=8))
        p.append(tube("cm_cable_front", (stack_x, 0.25 - 0.085, 1.97), (stack_x, 0.25 - 0.085, 1.58), 0.006, m["darksteel"], vertices=8))
        # D-handle hanging at z~1.42
        p.append(cyl("cm_handle_carabiner", 0.022, 0.075, (stack_x, 0.165, 1.54), m["steel"], vertices=14, bevel=0.006))
        p.append(torus("cm_handle_ring", 0.052, 0.016, (stack_x, 0.165, 1.43), m["rubber"], rot=(R(90), 0, 0), major_segments=24, minor_segments=8))
        p.append(cyl("cm_handle_grip", 0.026, 0.15, (stack_x, 0.165, 1.36), m["orange"] if s < 0 else m["rubber"], rot=(0, R(90), 0), vertices=16, bevel=0.008))
        # low row handle or ankle strap hanging at low pulley
        p.append(torus("cm_low_strap", 0.05, 0.013, (stack_x, 0.05, 0.33), m["rubber"], rot=(0, R(90), 0), major_segments=20, minor_segments=8))
        p.append(box("cm_grip_cap", (0.09, 0.08, 0.03), (x, 0.52, 2.15), m["orange"], bevel=0.01))
    # central bridge beams top/bottom
    p.append(box("cm_bridge_top", (2 * hx + 0.08, 0.085, 0.085), (0, 0.54, 2.10), m["ink"], bevel=0.014))
    p.append(box("cm_bridge_base", (2 * hx + 0.06, 0.08, 0.065), (0, 0.54, 0.13), m["gunmetal"], bevel=0.014))
    # chin-up bar across top front
    p.append(tube("cm_pullup", (-hx + 0.09, 0.24, 2.20), (hx - 0.09, 0.24, 2.20), 0.021, m["steel"], vertices=16))
    p.append(tube("cm_pullup_far", (-hx + 0.09, 0.58, 2.20), (hx - 0.09, 0.58, 2.20), 0.021, m["steel"], vertices=16))
    for s in (-1, 1):
        p.append(tube("cm_pullup_arm", (s * (hx - 0.06), 0.24, 2.14), (s * (hx - 0.06), 0.24, 2.20), 0.021, m["darksteel"], vertices=12))
    for gx in (-0.30, 0.0, 0.30):
        p.append(cyl("cm_pullup_grip", 0.03, 0.15, (gx, 0.24, 2.20), m["volt"] if gx == 0 else m["rubber"], rot=(0, R(90), 0), vertices=16, bevel=0.006))
    # central placard / instruction plate
    p.append(box("cm_placard", (0.42, 0.02, 0.27), (0, 0.495, 1.56), m["ink"], bevel=0.018))
    p.append(box("cm_placard_line1", (0.28, 0.008, 0.025), (0, 0.482, 1.62), m["volt"], bevel=0.006))
    p.append(box("cm_placard_line2", (0.32, 0.008, 0.016), (0, 0.482, 1.565), m["steel"]))
    p.append(box("cm_placard_line3", (0.24, 0.008, 0.016), (0, 0.482, 1.525), m["steel"]))
    # handle/strap hooks on tower sides
    for s in (-1, 1):
        p.append(box("cm_hook", (0.05, 0.05, 0.10), (s * (hx + 0.06), 0.24, 1.00), m["orange"], bevel=0.012))
    return p


# ── 7. Yoga props ───────────────────────────────────────────────────────────
def build_yoga_props(m=None):
    m = m or std_mats()
    p = []
    # two rolled mats (layered spirals at ends)
    for i, (x, y, col, r) in enumerate(((-0.52, 0.42, "yoga_purple", 0.078), (-0.30, 0.48, "yoga_teal", 0.072))):
        ang = R(6 + i * 10)
        roll = []
        roll.append(cyl("yg_roll", r, 0.62, (0, 0, 0), m[col], rot=(R(90), 0, 0), vertices=28, bevel=r * 0.16, segments=2))
        for k, rr in enumerate((r * 0.78, r * 0.54, r * 0.30)):
            roll.append(cyl("yg_roll_layer", rr, 0.626, (0, 0, 0), m["cream"] if k % 2 == 0 else m[col], rot=(R(90), 0, 0), vertices=24))
        roll.append(cyl("yg_roll_core", r * 0.14, 0.632, (0, 0, 0), m["ink"], rot=(R(90), 0, 0), vertices=16))
        # two straps around roll
        for yy in (-0.19, 0.19):
            roll.append(torus("yg_roll_strap", r + 0.006, 0.008, (0, yy, 0), m["ink"] if col == "yoga_purple" else m["orange"], rot=(R(90), 0, 0), major_segments=28, minor_segments=6))
        p.extend(xform(roll, loc=(x, y, r), rot=(0, 0, ang)))
    # flat mat partly unrolled on floor (right side)
    p.append(box("yg_flat_mat", (0.64, 1.72, 0.012), (0.48, -0.16, 0.008), m["yoga_purple"], bevel=0.008, uv_tile=None))
    p.append(box("yg_flat_mat_border", (0.56, 1.64, 0.004), (0.48, -0.16, 0.0155), m["yoga_teal"], bevel=0.003))
    # rolled edge at the top end of flat mat
    p.append(cyl("yg_flat_mat_roll", 0.078, 0.64, (0.48, 0.72, 0.078), m["yoga_purple"], rot=(0, R(90), 0), vertices=28, bevel=0.012))
    p.append(cyl("yg_flat_mat_roll_end", 0.05, 0.648, (0.48, 0.72, 0.078), m["cream"], rot=(0, R(90), 0), vertices=24))
    # cork blocks (2 flat + 1 angled on top)
    p.append(box("yg_block_a", (0.23, 0.15, 0.076), (-0.62, 0.08, 0.038), m["cork"], bevel=0.014, segments=3))
    p.append(box("yg_block_b", (0.23, 0.15, 0.076), (-0.60, -0.10, 0.038), m["cork"], rot=(0, 0, R(8)), bevel=0.014, segments=3))
    p.append(box("yg_block_c", (0.23, 0.15, 0.076), (-0.53, -0.03, 0.114), m["cork"], rot=(0, R(9), R(-22)), bevel=0.014, segments=3))
    p.append(box("yg_block_c_stripe", (0.06, 0.018, 0.004), (-0.53, -0.08, 0.156), m["orange"], rot=(0, R(9), R(-22))))
    # bolster
    b = []
    b.append(cyl("yg_bolster", 0.135, 0.64, (0, 0, 0), m["yoga_teal"], rot=(R(90), 0, 0), vertices=28, bevel=0.045, segments=4))
    for sy in (-1, 1):
        b.append(cyl("yg_bolster_cap", 0.09, 0.012, (0, sy * 0.323, 0), m["cream"], rot=(R(90), 0, 0), vertices=24, bevel=0.005))
        b.append(torus("yg_bolster_strap", 0.138, 0.011, (0, sy * 0.20, 0), m["ink"], rot=(R(90), 0, 0), major_segments=28, minor_segments=8))
    b.append(box("yg_bolster_tag", (0.10, 0.075, 0.012), (0, 0.02, 0.136), m["volt"], bevel=0.004))
    p.extend(xform(b, loc=(0.08, 0.56, 0.138), rot=(0, 0, R(-6))))
    # kettlebell
    p.append(sphere("yg_kettlebell", 0.125, (-0.72, -0.40, 0.143), m["black_matte"], segments=28, rings=14, scale=(1, 1, 1.04)))
    p.append(torus("yg_kettlebell_handle", 0.082, 0.022, (-0.72, -0.40, 0.285), m["black_matte"], rot=(R(90), 0, 0), major_segments=28, minor_segments=10))
    p.append(cyl("yg_kettlebell_base", 0.08, 0.012, (-0.72, -0.40, 0.012), m["ink"], vertices=24))
    p.append(torus("yg_kettlebell_band", 0.113, 0.012, (-0.72, -0.40, 0.085), m["orange"], major_segments=28, minor_segments=8))
    # foam roller
    fr = []
    fr.append(cyl("yg_foam_roller", 0.075, 0.45, (0, 0, 0), m["ink"], rot=(0, R(90), 0), vertices=24, bevel=0.022, segments=3))
    for xx in (-0.18, -0.09, 0.0, 0.09, 0.18):
        fr.append(cyl("yg_roller_groove", 0.0775, 0.016, (xx, 0, 0), m["darksteel"], rot=(0, R(90), 0), vertices=24))
    p.extend(xform(fr, loc=(0.03, -0.62, 0.075), rot=(0, R(14), R(3))))
    # yoga wheel (upright, cork with inner ring), positioned at right back
    w = []
    w.append(torus("yg_wheel", 0.165, 0.045, (0, 0, 0), m["cork"], rot=(R(90), 0, 0), major_segments=36, minor_segments=12))
    w.append(torus("yg_wheel_inner", 0.115, 0.012, (0, 0, 0), m["ink"], rot=(R(90), 0, 0), major_segments=32, minor_segments=8))
    for k in range(3):
        a = k * 2.094
        w.append(tube("yg_wheel_spoke", (math.cos(a) * 0.10, 0, math.sin(a) * 0.10), (math.cos(a) * 0.17, 0, math.sin(a) * 0.17), 0.014, m["ink"], vertices=10))
    p.extend(xform(w, loc=(0.88, 0.38, 0.21), rot=(R(10), 0, R(24))))
    # resistance loop bands lying flat
    p.append(torus("yg_band_a", 0.115, 0.016, (-0.35, -0.50, 0.022), m["orange"], rot=(0, 0, R(12)), major_segments=28, minor_segments=8, scale=(1.25, 0.75, 1)))
    p.append(torus("yg_band_b", 0.115, 0.016, (-0.47, -0.56, 0.024), m["volt"], rot=(0, 0, R(-9)), major_segments=28, minor_segments=8, scale=(1.15, 0.80, 1)))
    p.append(torus("yg_band_c", 0.115, 0.016, (-0.38, -0.66, 0.023), m["ink"], rot=(0, 0, R(24)), major_segments=28, minor_segments=8, scale=(1.20, 0.76, 1)))
    # cotton strap coiled
    p.append(torus("yg_strap_coil", 0.105, 0.018, (0.82, -0.52, 0.024), m["cream"], rot=(0, 0, R(5)), major_segments=28, minor_segments=8, scale=(1.12, 1.0, 1)))
    p.append(torus("yg_strap_coil2", 0.092, 0.012, (0.82, -0.52, 0.05), m["cream"], rot=(0, 0, R(5)), major_segments=28, minor_segments=8))
    return p


# ── 8. Ceiling fans + starburst chandelier (world coordinates) ─────────────
def ceiling_fan(name_prefix, cx, cy, ceiling_z=3.3, drop=0.30, angle=0.0, m=None):
    m = m or std_mats()
    p = []
    hub_z = ceiling_z - drop
    canopy_z = ceiling_z - 0.045
    # downrod + canopy + motor housing
    p.append(cyl(name_prefix + "_canopy", 0.075, 0.075, (cx, cy, canopy_z), m["white"], vertices=24, bevel=0.02))
    p.append(tube(name_prefix + "_rod", (cx, cy, hub_z + 0.05), (cx, cy, ceiling_z - 0.06), 0.016, m["white"], vertices=14))
    p.append(cyl(name_prefix + "_motor_top", 0.075, 0.09, (cx, cy, hub_z + 0.06), m["white"], vertices=24, bevel=0.022))
    p.append(cyl(name_prefix + "_motor", 0.118, 0.085, (cx, cy, hub_z), m["white"], vertices=32, bevel=0.032, segments=3))
    p.append(cyl(name_prefix + "_motor_trim", 0.108, 0.018, (cx, cy, hub_z - 0.05), m["offwhite"], vertices=32, bevel=0.008))
    p.append(cyl(name_prefix + "_hub_cap", 0.045, 0.045, (cx, cy, hub_z - 0.075), m["white"], vertices=20, bevel=0.012))
    # three blades (white, subtle pitch and slight droop)
    for k in range(3):
        a = angle + k * (2 * math.pi / 3)
        parts = []
        parts.append(box(name_prefix + "_blade", (0.64, 0.145, 0.018), (0.40, 0, 0), m["white"], bevel=0.03, segments=3))
        parts.append(box(name_prefix + "_blade_root", (0.18, 0.095, 0.028), (0.17, 0, 0), m["offwhite"], bevel=0.02, segments=2))
        # rotate around radial X axis for pitch, then z for arm angle, move to hub
        for o in parts:
            o.rotation_euler = (R(10), 0, 0)
        xform(parts, loc=(0, 0, 0), rot=(0, 0, a))
        xform(parts, loc=(cx, cy, hub_z - 0.015), rot=(R(4.5), 0, 0))
        p.extend(parts)
    return p


def chandelier_starburst(cx=3.45, cy=2.0, ceiling_z=3.3, hub_z=2.87, m=None):
    m = m or std_mats()
    p = []
    # hub as black central sphere/cylinder cluster
    p.append(sphere("ch_hub", 0.085, (cx, cy, hub_z), m["ink"], segments=20, rings=10))
    p.append(cyl("ch_hub_ring", 0.11, 0.035, (cx, cy, hub_z), m["darksteel"], rot=(R(90), 0, 0), vertices=24, bevel=0.01))
    # spokes: angles, lengths, colors, tilt
    spokes = [
        (8, 1.28, "warm"), (36, 0.82, "blue"), (67, 1.06, "warm"), (98, 0.66, "cyan"),
        (128, 1.24, "warm"), (158, 0.84, "blue"), (190, 1.12, "warm"), (219, 0.70, "cyan"),
        (248, 1.22, "blue"), (274, 0.86, "warm"), (302, 1.10, "warm"), (333, 0.72, "blue"),
    ]
    for idx, (deg, length, col) in enumerate(spokes):
        a = R(deg)
        dx, dy = math.cos(a), math.sin(a)
        tilt = math.radians(3.0 if idx % 2 == 0 else -3.5)
        p1 = (cx + dx * 0.06, cy + dy * 0.06, hub_z)
        p2 = (cx + dx * length, cy + dy * length, hub_z + math.sin(tilt) * length * 0.18)
        mat_led = m["warm_emit"] if col == "warm" else (m["blue_emit"] if col == "blue" else m["cyan_emit"])
        p.append(tube(f"ch_spoke_{idx}", p1, p2, 0.031, mat_led, vertices=14))
        # dark connectors at both ends + at hub
        v = Vector(p2) - Vector(p1)
        u = v.normalized()
        p.append(tube(f"ch_nearend_{idx}", Vector(p1), Vector(p1) + u * 0.10, 0.036, m["ink"], vertices=14))
        p.append(tube(f"ch_endcap_{idx}", Vector(p2) - u * 0.045, Vector(p2) + u * 0.018, 0.036, m["ink"], vertices=14))
        # slim diffuser line highlight (white core)
        p.append(tube(f"ch_core_{idx}", Vector(p1) + u * 0.12, Vector(p2) - u * 0.055, 0.014, m["white"], vertices=10))
        # ceiling suspension cable at 65% along arm + small white canopy
        px = cx + dx * length * 0.66; py = cy + dy * length * 0.66
        p.append(tube(f"ch_cable_{idx}", (px, py, hub_z + 0.02), (px, py, ceiling_z - 0.02), 0.0045, m["offwhite"], vertices=8))
        p.append(cyl(f"ch_canopy_{idx}", 0.022, 0.035, (px, py, ceiling_z - 0.03), m["white"], vertices=12, bevel=0.008))
    # a couple of slanted shorter spokes for less flat shape
    for j, (deg, length, col) in enumerate(((22, 0.54, "warm"), (210, 0.52, "blue"))):
        a = R(deg)
        dx, dy, dz = math.cos(a) * 0.84, math.sin(a) * 0.84, 0.54
        p1 = (cx + dx * 0.08, cy + dy * 0.08, hub_z + dz * 0.08)
        p2 = (cx + dx * length, cy + dy * length, hub_z + dz * length)
        mat_led = m["warm_emit"] if col == "warm" else m["blue_emit"]
        p.append(tube(f"ch_diag_{j}", p1, p2, 0.029, mat_led, vertices=14))
        p.append(tube(f"ch_diag_cap_{j}", Vector(p2) - (Vector(p2) - Vector(p1)).normalized() * 0.04, p2, 0.034, m["ink"], vertices=14))
    p.append(tube("ch_center_cable", (cx, cy, hub_z + 0.08), (cx, cy, ceiling_z - 0.01), 0.005, m["offwhite"], vertices=8))
    p.append(cyl("ch_center_canopy", 0.035, 0.035, (cx, cy, ceiling_z - 0.025), m["ink"], vertices=16, bevel=0.01))
    return p
