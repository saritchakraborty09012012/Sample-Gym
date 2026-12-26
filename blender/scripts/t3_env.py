"""Gym interior environment builders for Club T3 GYM (Sector 4, Bokaro).
World layout (metres): X = width (-6.2 left / +6.2 right), Y = depth from entrance (0) to back wall (14.4), Z up.
Zones observed in supplied walkthrough stills:
  - turf sprint lane down the centre (x -0.95..0.95)
  - dark grey speckled rubber cardio floor on the left with treadmills / spin bikes / rower
  - warm wood-laminate studio floor on the right with mirror wall, chandelier, rig
  - cream back wall slogans; charcoal columns with orange trim; black ceiling with chevron LED pendants
"""
import bpy
import math
import os
from mathutils import Vector
from t3lib import (box, plane, cyl, sphere, torus, tube, beam, text_mesh, mat, std_mats, add_area, add_point,
                   add_spot, setup_world, TEX, hex_rgb)

R = math.radians

W = 6.2          # half width
L = 14.4         # gym length
H = 3.35         # ceiling height
TURF_HX = 0.95   # turf half width
COL_X = 1.30
COL_YS = (3.4, 6.8, 10.2, 12.9)
COL_W = 0.42


def build_shell(m=None):
    """Walls, ceiling, columns, soffits, mirrors, AC units, partition, conduits (world coords)."""
    m = m or std_mats()
    wall_white = mat("T3_Wall_Soft_White", "#DCDAD3", roughness=0.86)
    wall_grey = mat("T3_Wall_Grey_Paint", "#8E9296", roughness=0.8)
    wall_cream = mat("T3_Backwall_Cream", "#E4DCCB", roughness=0.88)
    skirt = mat("T3_Skirting_Black", "#101114", roughness=0.5)
    trim_wood = mat("T3_Slatted_Oak", "#8B5A34", roughness=0.55, texture="wood_floor.png")
    ac_white = mat("T3_AC_White", "#ECEBE6", roughness=0.36)
    p = []
    # ── floors base (sub-floor; floor set overlays) ─────────────────────────
    p.append(box("shell_subfloor", (2 * W + 0.6, L + 0.6, 0.12), (0, L / 2, -0.08), m["black_matte"]))
    # ── ceiling ─────────────────────────────────────────────────────────────
    p.append(box("shell_ceiling", (2 * W + 0.8, L + 0.8, 0.12), (0, L / 2, H + 0.06), m["charcoal"], uv_tile=2.0))
    # ceiling perimeter masking (black border)
    p.append(box("shell_ceiling_edge_f", (2 * W, 0.5, 0.16), (0, -0.1, H - 0.02), m["ink"]))
    # cross beams at column lines (black, 0.45 deep)
    for cy in COL_YS:
        p.append(box(f"shell_beam_{cy}", (2 * W, 0.38, 0.34), (0, cy, H - 0.17), m["charcoal"], bevel=0.02))
    # longitudinal spine beam above lane
    p.append(box("shell_spine_beam", (0.44, L - 0.6, 0.30), (0, L / 2, H - 0.27), m["charcoal"], bevel=0.02))
    # left service soffit (bulkhead) — lower ceiling hosting AC & services
    p.append(box("shell_left_soffit", (1.25, L, 0.6), (-W + 0.625, L / 2, H - 0.30), wall_grey, bevel=0.02))
    p.append(box("shell_left_soffit_face", (0.04, L, 0.16), (-W + 1.25, L / 2, H - 0.52), wall_white))
    # ── left wall (cardio side) near-white, with mirror/glass bays ──────────
    p.append(box("shell_wall_left", (0.30, L + 0.6, H + 0.2), (-W - 0.15, L / 2, H / 2 - 0.06), wall_white))
    p.append(box("shell_skirt_left", (0.035, L, 0.12), (-W + 0.018, L / 2, 0.06), skirt))
    # mirror bays on left wall (black frame + orange accent) = reflected cardio zone
    bays = [(1.3, 3.15), (3.65, 5.5), (6.0, 7.85), (8.55, 10.2)]
    for i, (y0, y1) in enumerate(bays):
        cy = (y0 + y1) / 2; length = y1 - y0
        p.append(box(f"shell_leftmirror_frame_{i}", (0.06, length + 0.12, 2.16), (-W + 0.03, cy, 1.32), m["ink"], bevel=0.012))
        p.append(box(f"shell_leftmirror_{i}", (0.035, length, 2.02), (-W + 0.062, cy, 1.32), m["mirror"]))
        p.append(box(f"shell_leftmirror_accent_{i}", (0.075, 0.035, 2.02), (-W + 0.065, y1 + 0.015, 1.32), m["orange"]))
        p.append(box(f"shell_leftmirror_rail_{i}", (0.085, length + 0.10, 0.04), (-W + 0.045, cy, 2.42), m["steel"]))
    # ── right wall (studio) — mirror wall with black/orange frames ──────────
    p.append(box("shell_wall_right", (0.30, L + 0.6, H + 0.2), (W + 0.15, L / 2, H / 2 - 0.06), wall_white))
    p.append(box("shell_skirt_right", (0.035, L, 0.12), (W - 0.018, L / 2, 0.06), skirt))
    # mirror bays along right wall (studio side) from y=1.3..13.5
    seg = 2.0
    y = 1.35
    for i in range(6):
        cy = y + seg / 2
        p.append(box(f"shell_r_mirror_frame_{i}", (0.07, seg + 0.10, 2.34), (W - 0.035, cy, 1.36), m["ink"], bevel=0.014))
        p.append(box(f"shell_r_mirror_{i}", (0.04, seg, 2.22), (W - 0.075, cy, 1.36), m["mirror"]))
        p.append(box(f"shell_r_mirror_accent_{i}", (0.085, 0.04, 2.22), (W - 0.08, y - 0.02, 1.36), m["orange"]))
        y += seg + 0.06
    # top orange reveal line & warm wood slat backdrop at studio far corner
    p.append(box("shell_r_top_reveal", (0.035, 12.8, 0.035), (W - 0.055, 7.4, 2.60), m["orange"]))
    # ── back wall (cream slogan wall) ───────────────────────────────────────
    p.append(box("shell_wall_back", (2 * W + 0.6, 0.30, H + 0.2), (0, L + 0.15, H / 2 - 0.06), wall_cream))
    p.append(box("shell_skirt_back", (2 * W, 0.04, 0.13), (0, L - 0.02, 0.065), skirt))
    p.append(box("shell_back_top_band", (2 * W, 0.035, 0.10), (0, L - 0.018, H - 0.14), m["ink"]))
    # warm wood slat feature panel on back wall right side (studio end)
    for k in range(24):
        x = 2.0 + k * 0.16
        p.append(box(f"shell_slat_{k}", (0.055, 0.035, 2.55), (x, L - 0.04, 1.36), trim_wood, bevel=0.006))
    p.append(box("shell_slat_backing", (3.95, 0.02, 2.6), (3.84, L - 0.02, 1.36), m["ink"]))
    # light-grey wainscot on back wall left zone
    p.append(box("shell_back_wainscot", (3.4, 0.03, 0.95), (-4.25, L - 0.02, 0.475), wall_grey))
    p.append(box("shell_back_wainscot_top", (3.4, 0.05, 0.035), (-4.25, L - 0.035, 0.965), m["steel"]))
    # ── front wall (entrance) with glass-door opening ───────────────────────
    door_hx = 0.86
    door_h = 2.42
    # left / right wall pieces around opening and lintel
    p.append(box("shell_front_left", (W - door_hx + 0.2, 0.30, H + 0.2), (-(W + door_hx) / 2 - 0.1, -0.15, H / 2 - 0.06), m["charcoal"]))
    p.append(box("shell_front_right", (W - door_hx + 0.2, 0.30, H + 0.2), ((W + door_hx) / 2 + 0.1, -0.15, H / 2 - 0.06), m["charcoal"]))
    p.append(box("shell_front_lintel", (2 * door_hx + 0.1, 0.32, H - door_h + 0.25), (0, -0.16, (H + door_h) / 2 + 0.06), m["charcoal"]))
    # door frame trim (black steel) with volt reveal
    p.append(box("shell_door_jamb_l", (0.08, 0.36, door_h + 0.05), (-door_hx - 0.03, -0.15, door_h / 2), m["ink"], bevel=0.012))
    p.append(box("shell_door_jamb_r", (0.08, 0.36, door_h + 0.05), (door_hx + 0.03, -0.15, door_h / 2), m["ink"], bevel=0.012))
    p.append(box("shell_door_head", (2 * door_hx + 0.2, 0.36, 0.09), (0, -0.15, door_h + 0.045), m["ink"], bevel=0.012))
    p.append(box("shell_door_volt_l", (0.02, 0.04, door_h - 0.1), (-door_hx + 0.035, 0.01, door_h / 2), m["volt_emit"]))
    p.append(box("shell_door_volt_r", (0.02, 0.04, door_h - 0.1), (door_hx - 0.035, 0.01, door_h / 2), m["volt_emit"]))
    # interior front wall light-grey panels either side of door
    p.append(box("shell_front_panel_l", (2.4, 0.03, 2.1), (-3.0, 0.015, 1.25), wall_grey))
    p.append(box("shell_front_panel_r", (2.4, 0.03, 2.1), (3.0, 0.015, 1.25), wall_grey))
    p.append(box("shell_front_panel_line_l", (2.4, 0.035, 0.035), (-3.0, 0.02, 2.32), m["orange"]))
    p.append(box("shell_front_panel_line_r", (2.4, 0.035, 0.035), (3.0, 0.02, 2.32), m["orange"]))
    # ── columns with orange trim ─────────────────────────────────────────────
    for i, cy in enumerate(COL_YS):
        for s in (-1, 1):
            cx = s * COL_X
            p.append(box(f"shell_col_{i}_{s}", (COL_W, COL_W, H), (cx, cy, H / 2), m["charcoal_panel"], bevel=0.018, uv_tile=1.6))
            p.append(box(f"shell_col_base_{i}_{s}", (COL_W + 0.06, COL_W + 0.06, 0.14), (cx, cy, 0.07), m["ink"], bevel=0.016))
            # orange vertical trim on the lane-facing inner front corner
            tx = cx - s * (COL_W / 2 + 0.006)
            p.append(box(f"shell_col_trim_{i}_{s}", (0.034, 0.05, H - 0.22), (tx, cy - COL_W / 2 + 0.05, H / 2 + 0.02), m["orange"], bevel=0.006))
            # volt micro reveal on outer front edge (subtle)
            p.append(box(f"shell_col_edge_{i}_{s}", (0.02, 0.02, H - 0.3), (cx + s * (COL_W / 2 - 0.015), cy - COL_W / 2 - 0.006, H / 2), m["darksteel"]))
            # capital collar
            p.append(box(f"shell_col_collar_{i}_{s}", (COL_W + 0.07, COL_W + 0.07, 0.12), (cx, cy, H - 0.46), m["ink"], bevel=0.02))
    # ── right-side grey partition with slats + yellow handle (from entry view) ──
    px, py = 2.72, 3.55
    p.append(box("shell_partition", (2.1, 0.12, 2.66), (px + 0.95, py, 1.33), wall_grey, bevel=0.02))
    p.append(box("shell_partition_cap", (2.14, 0.15, 0.05), (px + 0.95, py, 2.665), m["ink"], bevel=0.01))
    for k in range(9):
        p.append(box(f"shell_partition_slat_{k}", (0.04, 0.03, 0.72), (px + 0.12 + k * 0.075, py - 0.07, 0.62), m["ink"]))
    p.append(box("shell_partition_handle", (0.045, 0.06, 0.62), (px + 0.10, py - 0.12, 1.36), m["yellow"], bevel=0.014))
    p.append(box("shell_partition_handle_mount_a", (0.02, 0.07, 0.04), (px + 0.10, py - 0.08, 1.60), m["steel"]))
    p.append(box("shell_partition_handle_mount_b", (0.02, 0.07, 0.04), (px + 0.10, py - 0.08, 1.12), m["steel"]))
    p.append(box("shell_partition_inset", (0.90, 0.02, 0.95), (px + 1.55, py - 0.07, 1.62), m["charcoal_panel"]))
    # ── AC units on the left (white split units with conduit/trunking) ───────
    for i, (ay, az) in enumerate(((5.2, 2.52), (10.6, 2.52))):
        p.append(box(f"shell_ac_{i}", (0.26, 1.02, 0.30), (-W + 0.16, ay, az), ac_white, bevel=0.045, segments=3))
        p.append(box(f"shell_ac_vent_{i}", (0.02, 0.86, 0.11), (-W + 0.30, ay, az - 0.075), m["darksteel"], bevel=0.01))
        for k in range(9):
            p.append(box(f"shell_ac_vane_{i}_{k}", (0.035, 0.88, 0.012), (-W + 0.315, ay, az - 0.125 + k * 0.012), m["ink"]))
        p.append(box(f"shell_ac_badge_{i}", (0.012, 0.16, 0.035), (-W + 0.30, ay + 0.33, az + 0.07), m["steel"]))
        # white cable trunking running horizontally above mirror bays
        p.append(box(f"shell_trunking_{i}", (0.06, 4.6, 0.07), (-W + 0.03, ay - 0.4, 2.72), ac_white, bevel=0.012))
        p.append(box(f"shell_trunking_drop_{i}", (0.06, 0.07, 0.6), (-W + 0.03, ay + 1.84, 2.44), ac_white, bevel=0.012))
    # conduit pipes near ceiling left (white) for realism
    p.append(tube("shell_conduit_a", (-W + 0.06, 0.5, 2.86), (-W + 0.06, 13.9, 2.86), 0.024, ac_white, vertices=10))
    p.append(tube("shell_conduit_b", (-W + 0.06, 0.5, 2.78), (-W + 0.06, 9.2, 2.78), 0.016, ac_white, vertices=10))
    for cy in (3.2, 6.5, 9.8, 13.0):
        p.append(box("shell_conduit_clip", (0.07, 0.04, 0.13), (-W + 0.06, cy, 2.86), m["ink"]))
    # ceiling-mounted small black speakers
    for (sx, sy) in ((-3.9, 2.1), (3.9, 2.1), (-3.9, 8.6), (3.9, 11.6)):
        p.append(box("shell_speaker", (0.22, 0.22, 0.16), (sx, sy, H - 0.08), m["ink"], bevel=0.025))
        p.append(cyl("shell_speaker_cone", 0.075, 0.02, (sx, sy, H - 0.165), m["rubber"], vertices=20))
    return p


def build_floor_set(m=None):
    """Rubber cardio floor, warm wood studio floor, trims, skirting (turf is separate asset)."""
    m = m or std_mats()
    rubber = m["rubber_floor"]
    wood = m["wood"]
    tread = mat("T3_Transition_Aluminium", "#9EA3A8", metallic=0.9, roughness=0.32)
    p = []
    # rubber zone left: x -W..-TURF_HX, y 0..L ; wood zone right: x TURF_HX..W
    p.append(box("floor_rubber", (W - TURF_HX + 0.05, L, 0.04), (-(W + TURF_HX) / 2 + 0.02, L / 2, -0.02), rubber, uv_tile=2.2))
    p.append(box("floor_wood", (W - TURF_HX + 0.05, L, 0.04), ((W + TURF_HX) / 2 - 0.02, L / 2, -0.02), wood, uv_tile=3.2))
    # sub base under lane (turf asset overlays)
    p.append(box("floor_lane_base", (2 * TURF_HX + 0.02, L, 0.03), (0, L / 2, -0.02), m["black_matte"]))
    # aluminium transition strips along the lane edges
    for s in (-1, 1):
        p.append(box(f"floor_transition_{s}", (0.07, L, 0.05), (s * (TURF_HX + 0.035), L / 2, -0.016), tread, bevel=0.008))
        p.append(box(f"floor_transition_inlay_{s}", (0.012, L, 0.004), (s * (TURF_HX + 0.035), L / 2, 0.0105), m["ink"]))
    # expansion joints in rubber floor (thin dark lines every 4.8 m)
    for i, jy in enumerate((4.8, 9.6)):
        p.append(box(f"floor_rubber_joint_{i}", (W - TURF_HX - 0.05, 0.012, 0.004), (-(W + TURF_HX) / 2, jy, 0.002), m["ink"]))
        p.append(box(f"floor_wood_joint_{i}", (W - TURF_HX - 0.05, 0.012, 0.004), ((W + TURF_HX) / 2, jy, 0.002), m["charcoal"]))
    # studio zone inlay border (dark wood strip framing the lifting platform area)
    p.append(box("floor_inlay_a", (0.10, 4.6, 0.006), (3.55, 8.2, 0.003 + 0.001), m["charcoal"]))
    p.append(box("floor_inlay_b", (0.10, 4.6, 0.006), (5.35, 8.2, 0.004), m["charcoal"]))
    p.append(box("floor_inlay_c", (1.90, 0.10, 0.006), (4.45, 5.9, 0.004), m["charcoal"]))
    p.append(box("floor_inlay_d", (1.90, 0.10, 0.006), (4.45, 10.5, 0.004), m["charcoal"]))
    # entry threshold plate
    p.append(box("floor_entry_plate", (1.72, 0.18, 0.03), (0, 0.10, 0.012), m["darksteel"], bevel=0.01))
    p.append(box("floor_entry_plate_grip", (1.56, 0.05, 0.006), (0, 0.10, 0.029), m["ink"]))
    return p


def build_turf_lane(m=None, plain=False):
    """Artificial turf sprint lane in world coordinates, 3 panels + rubber edge bindings."""
    m = m or std_mats()
    p = []
    hx = TURF_HX - 0.01
    z = 0.022
    # 3 panels along length for seam detail
    panels = [(0.10, 4.85), (4.85, 9.50), (9.50, 14.22)]
    for i, (y0, y1) in enumerate(panels):
        cy = (y0 + y1) / 2; ln = y1 - y0
        p.append(box(f"turf_panel_{i}", (2 * hx, ln, 0.036), (0, cy, z), m["turf"], uv_tile=1.35, bevel=0.006))
    # seams (dark binding between panels)
    for i, sy in enumerate((4.85, 9.50)):
        p.append(box(f"turf_seam_{i}", (2 * hx, 0.014, 0.004), (0, sy, z + 0.019), mat("T3_Turf_Seam", "#1E3A21", roughness=0.9)))
    # rubber edge bindings
    for s in (-1, 1):
        p.append(box(f"turf_binding_{s}", (0.06, L - 0.16, 0.04), (s * (TURF_HX - 0.035), L / 2, z + 0.001), m["ink"], bevel=0.006))
    # subtle lighter mown stripes (two broad bands, 1% tone shift via thin overlay strips)
    stripe = mat("T3_Turf_Stripe", "#357A3C", roughness=0.92)
    for i, cy in enumerate((2.5, 7.2, 11.9)):
        p.append(box(f"turf_stripe_{i}", (2 * hx - 0.16, 2.0, 0.002), (0, cy, z + 0.0185), stripe))
    # white speed-ladder rung markers at far end (subtle, functional-training cue)
    line_mat = mat("T3_Turf_Line_White", "#E6E4DA", roughness=0.8)
    for k in range(5):
        ly = 12.35 + k * 0.34
        p.append(box(f"turf_rung_{k}", (0.70, 0.045, 0.003), (0, ly, z + 0.0195), line_mat))
    # two training cones (volt) at far lane edge
    cone = mat("T3_Cone_Volt", "#D9F24A", roughness=0.45)
    for i, (cx, cy) in enumerate(((-0.62, 13.7), (0.62, 13.7))):
        p.append(cyl(f"turf_cone_{i}", 0.105, 0.02, (cx, cy, 0.052), cone, vertices=20))
        p.append(cyl(f"turf_cone_body_{i}", 0.085, 0.20, (cx, cy, 0.15), cone, radius2=0.022, vertices=20))
        p.append(cyl(f"turf_cone_band_{i}", 0.052, 0.04, (cx, cy, 0.175), m["ink"], radius2=0.044, vertices=20))
    return p


def build_ceiling_lights(m=None):
    """Chevron LED pendants over lane, linear tubes above cardio/studio, blue cove strips (emissive)."""
    m = m or std_mats()
    p = []
    # ── chevron pendants: 5 along lane, alternating warm / blue ─────────────
    chevrons = [
        # y, z_tip, color, half-width, depth, x
        (1.95, 2.38, "warm", 0.80, 0.34, 0.02),
        (4.35, 2.50, "blue", 0.74, 0.30, -0.04),
        (6.70, 2.60, "warm", 0.78, 0.32, 0.03),
        (9.05, 2.70, "blue", 0.72, 0.30, -0.03),
        (11.35, 2.78, "warm", 0.76, 0.31, 0.02),
    ]
    for i, (cy, z, col, hw, depth, cx) in enumerate(chevrons):
        em = m["warm_emit"] if col == "warm" else m["blue_emit"]
        # vertex at (cx, cy - depth*0.2, z+0.10); two tips toward (cx ± hw, cy + depth)
        peak = Vector((cx, cy - depth * 0.25, z + 0.10))
        for s in (-1, 1):
            tip = Vector((cx + s * hw, cy + depth, z))
            v = tip - peak; ln = v.length; u = v.normalized()
            # slim warm/blue diffuser tube (rounded)
            p.append(tube(f"light_chev_{i}_{s}", peak, tip, 0.024, em, vertices=12))
            # black bottom housing bar slightly below for fixture look
            p.append(tube(f"light_chev_house_{i}_{s}", peak + Vector((0, 0.0, 0.03)) + Vector((0, 0, 0.0)), tip + Vector((0, 0, 0.03)), 0.026, m["ink"], vertices=10))
            # end cap
            p.append(sphere(f"light_chev_cap_{i}_{s}", 0.030, tip, m["ink"], segments=12, rings=6))
        p.append(box(f"light_chev_joint_{i}", (0.075, 0.075, 0.075), peak + Vector((0, 0, 0.01)), m["ink"], bevel=0.02))
        # suspension cables (white) from ceiling
        for s in (-1, 1):
            anchor = Vector((cx + s * hw * 0.55, cy + depth * 0.45, z + 0.08))
            p.append(tube(f"light_chev_cable_{i}_{s}", anchor, (anchor.x, anchor.y, H), 0.005, m["offwhite"], vertices=8))
            p.append(cyl(f"light_chev_rosette_{i}_{s}", 0.032, 0.022, (anchor.x, anchor.y, H - 0.011), m["ink"], vertices=14))
        # central power drop
        p.append(tube(f"light_chev_drop_{i}", peak, (peak.x, peak.y, H), 0.006, m["offwhite"], vertices=8))
    # ── linear LED tubes (warm) flush on ceiling above cardio & studio ──────
    tubes = [
        (-4.35, 1.6, 1.55, 0.0), (-4.35, 5.0, 1.55, 0.0), (-4.35, 9.0, 1.55, 0.0), (-3.2, 12.6, 1.3, 0.0),
        (3.3, 1.6, 1.35, 0.0), (3.9, 6.1, 1.35, 0.0), (4.9, 11.9, 1.35, 0.0), (-3.6, 13.7, 1.1, 0.0),
    ]
    for i, (cx, cy, ln, rot) in enumerate(tubes):
        z = H - 0.085
        p.append(box(f"light_tube_house_{i}", (ln + 0.08, 0.075, 0.045), (cx, cy, z + 0.032), m["ink"], bevel=0.012))
        p.append(box(f"light_tube_led_{i}", (ln, 0.045, 0.026), (cx, cy, z), m["warm_emit"], bevel=0.01))
        p.append(box(f"light_tube_end_a_{i}", (0.035, 0.08, 0.06), (cx - ln / 2 - 0.015, cy, z + 0.025), m["charcoal"]))
        p.append(box(f"light_tube_end_b_{i}", (0.035, 0.08, 0.06), (cx + ln / 2 + 0.015, cy, z + 0.025), m["charcoal"]))
    # ── blue LED cove strips along lane soffit/columns line & left bulkhead ──
    for s in (-1, 1):
        p.append(box(f"light_cove_lane_{s}", (0.035, L - 1.0, 0.03), (s * 0.62, L / 2, H - 0.075), m["blue_emit"]))
    p.append(box("light_cove_left_bulkhead", (0.03, L - 1.4, 0.035), (-W + 1.26, L / 2, H - 0.585), m["blue_emit"]))
    # small ceiling downlights (dim warm) in studio corners
    for (dx, dy) in ((5.5, 2.3), (5.5, 6.0), (2.6, 9.3), (5.4, 12.9)):
        p.append(cyl("light_down_can", 0.06, 0.03, (dx, dy, H - 0.015), m["ink"], vertices=18))
        p.append(cyl("light_down_disc", 0.042, 0.012, (dx, dy, H - 0.036), m["warm_emit"], vertices=18))
    return p


def build_fans_chandelier(m=None):
    """White 3-blade ceiling fans + studio starburst chandelier (world coords)."""
    from t3_equipment import ceiling_fan, chandelier_starburst
    m = m or std_mats()
    p = []
    # lane fans (long drop) + studio fans
    fans = [(-0.02, 2.5, 0.62, 12.0), (0.03, 6.2, 0.58, 48.0), (-0.02, 9.8, 0.60, 80.0),
            (3.5, 4.6, 0.42, 20.0), (4.4, 12.0, 0.46, 65.0)]
    for i, (fx, fy, drop, ang) in enumerate(fans):
        p.extend(ceiling_fan(f"fan_{i}", fx, fy, ceiling_z=H, drop=drop, angle=R(ang), m=m))
    # chandelier
    p.extend(chandelier_starburst(cx=3.75, cy=8.4, ceiling_z=H, hub_z=2.92, m=m))
    # wall fans (white, on back wall / right wall corners) — simple guard + blades + bracket
    for i, (wx, wy, wz) in enumerate(((5.75, 13.9, 2.55), (-5.8, 13.85, 2.6))):
        p.append(cyl(f"wfan_rod_{i}", 0.014, 0.28, (wx, wy - 0.14, wz + 0.14), m["white"], rot=(R(90), 0, 0), vertices=10))
        hub = Vector((wx, wy - 0.30, wz))
        p.append(cyl(f"wfan_motor_{i}", 0.085, 0.085, hub, m["white"], rot=(R(90), 0, 0), vertices=22, bevel=0.02))
        for k in range(3):
            a = R(k * 120 + 25)
            blade = box(f"wfan_blade_{i}_{k}", (0.42, 0.014, 0.095), (hub.x + math.cos(a) * 0.24, hub.y - 0.02, hub.z + math.sin(a) * 0.24),
                        m["white"], bevel=0.014)
            blade.rotation_euler = (0.0, -a, 0.0)
        p.append(torus(f"wfan_ring_{i}", 0.27, 0.008, (hub.x, hub.y - 0.06, hub.z), m["steel"], rot=(R(90), 0, 0), major_segments=32, minor_segments=6))
        for k in range(10):
            a = R(k * 36)
            p.append(tube(f"wfan_spoke_{i}_{k}", (hub.x, hub.y - 0.06, hub.z),
                          (hub.x + math.cos(a) * 0.27, hub.y - 0.06, hub.z + math.sin(a) * 0.27), 0.004, m["steel"], vertices=6))
    return p


def build_text_wall(m=None):
    """Back-wall TRAIN / TRANSFORM / THRIVE letters + entry logo wall lockup (world coords)."""
    m = m or std_mats()
    p = []
    # Slogan on cream back wall, around x=-2.55, z lines
    tx = -2.55
    p.append(text_mesh("slogan_train", "TRAIN", 0.56, (tx, L - 0.045, 2.02), m["ink"], font="SairaCondensed-ExtraBold.ttf",
                       extrude=0.035, bevel_depth=0.004, spacing=1.02))
    p.append(text_mesh("slogan_transform", "TRANSFORM", 0.43, (tx, L - 0.045, 1.62), m["orange"], font="SairaCondensed-ExtraBold.ttf",
                       extrude=0.035, bevel_depth=0.004, spacing=1.02))
    p.append(text_mesh("slogan_thrive", "THRIVE", 0.52, (tx, L - 0.045, 1.25), m["ink"], font="SairaCondensed-ExtraBold.ttf",
                       extrude=0.035, bevel_depth=0.004, spacing=1.02))
    # thin volt underline accent (small original detail)
    p.append(box("slogan_accent", (0.62, 0.03, 0.03), (tx + 0.62, L - 0.032, 1.70), m["volt"], bevel=0.008))
    # ── entry logo wall inside above doors: white italic CLUB, volt T3, white GYM ──
    ly, lz = 0.055, 2.86
    p.append(text_mesh("logo_club", "CLUB", 0.30, (0.56, ly, lz), m["white"], font="SairaCondensed-Black.ttf", extrude=0.03, bevel_depth=0.004, italic=0.32, rotation_z=math.pi))
    p.append(text_mesh("logo_t3", "T3", 0.50, (0.0, ly, lz - 0.015), m["volt_emit"], font="SairaCondensed-Black.ttf", extrude=0.035, bevel_depth=0.005, italic=0.32, rotation_z=math.pi))
    p.append(text_mesh("logo_gym", "GYM", 0.30, (-0.60, ly, lz), m["white"], font="SairaCondensed-Black.ttf", extrude=0.03, bevel_depth=0.004, italic=0.32, rotation_z=math.pi))
    # volt underline "light line" beneath lockup
    p.append(box("logo_underline", (1.55, 0.028, 0.032), (0.06, ly, 2.48), m["volt_emit"], bevel=0.008))
    # subtle tagline plate on back wall right under slats? small metal plaque
    p.append(box("slogan_plaque", (0.44, 0.02, 0.14), (-0.94, L - 0.035, 1.48), m["charcoal"], bevel=0.012))
    p.append(box("slogan_plaque_stripe", (0.30, 0.012, 0.016), (-0.94, L - 0.048, 1.49), m["volt"]))
    return p


def _framed_panel(m, prefix, loc, width, height, art, art_canvas_name=None):
    """One portrait framed print on a wall at y=y0 facing the entrance (-Y): black frame, volt accent line,
    gallery label plate, small picture light."""
    frame = mat("T3_Art_Frame_Black", "#0E0F12", roughness=0.35, coat=0.3)
    plate = mat("T3_Art_Label", "#D9D5CA", roughness=0.6)
    x0, y0, z0 = loc
    p = []
    # frame bars
    p.append(box(prefix + "_frame_back", (width + 0.12, 0.05, height + 0.12), (x0, y0 + 0.02, z0), frame, bevel=0.014))
    p.append(box(prefix + "_fin_volt_bottom", (width + 0.10, 0.045, 0.022), (x0, y0 - 0.014, z0 - height / 2 - 0.055), m["volt"], bevel=0.006))
    p.append(box(prefix + "_fin_volt_top", (width + 0.10, 0.035, 0.016), (x0, y0 - 0.008, z0 + height / 2 + 0.060), m["darksteel"]))
    # art plane (in front of frame back)
    p.append(plane(art_canvas_name or (prefix + "_canvas"), width, height, (x0, y0 - 0.012, z0), art, rot=(R(90), 0, 0)))
    # small gallery label plate
    p.append(box(prefix + "_label", (0.30, 0.012, 0.075), (x0 + width / 2 - 0.24, y0 - 0.02, z0 - height / 2 - 0.11), plate, bevel=0.005))
    p.append(box(prefix + "_label_line", (0.20, 0.006, 0.012), (x0 + width / 2 - 0.27, y0 - 0.028, z0 - height / 2 - 0.10), m["ink"]))
    p.append(box(prefix + "_label_line2", (0.14, 0.006, 0.008), (x0 + width / 2 - 0.30, y0 - 0.028, z0 - height / 2 - 0.125), m["ink"]))
    # brass picture light above
    p.append(box(prefix + "_light_arm", (0.03, 0.16, 0.03), (x0, y0 - 0.09, z0 + height / 2 + 0.14), m["darksteel"], bevel=0.008))
    p.append(box(prefix + "_light_bar", (0.56, 0.07, 0.045), (x0, y0 - 0.15, z0 + height / 2 + 0.12), m["darksteel"], bevel=0.016))
    p.append(box(prefix + "_light_glow", (0.48, 0.03, 0.012), (x0, y0 - 0.15, z0 + height / 2 + 0.096), m["warm_emit"]))
    return p


# Owner-supplied gym wall art (refs/owner_art/, 896x1200): framed prints for the back wall.
# Note (D-029): the old invented 'Rising Sun Sentinel' entry-wall panel was removed at the owner's request.
OWNER_WALL_ART = (
    ("oart_warrior", "owner_art_warrior.jpg"),   # ink warrior raising a sledgehammer before a red sun
    ("oart_tiger", "owner_art_tiger.jpg"),       # roaring tiger holding dumbbells before a red sun
)


def build_owner_wall_art(m=None, xs=(-5.42, -4.42), width=0.80, z0=1.72):
    """Two framed owner-supplied prints above the back-wall wainscot, left of the TRAIN / TRANSFORM / THRIVE slogan."""
    m = m or std_mats()
    height = width * 1200.0 / 896.0
    y0 = L - 0.05   # frame back sits just in front of the back wall inner face (y = L)
    p = []
    for i, (key, tex) in enumerate(OWNER_WALL_ART):
        art = mat("T3_OwnerArt_" + key, "#EFE9DD", roughness=0.8, texture=tex)
        p.extend(_framed_panel(m, key, (xs[i], y0, z0), width, height, art))
    return p


def stage_gym_lighting(bright=1.0):
    """Practical + soft lighting for interior renders (EEVEE)."""
    setup_world("#06070A", 0.22)
    # chevron pendant glows
    for (y, z, col) in ((1.95, 2.40, "warm"), (4.35, 2.52, "blue"), (6.70, 2.62, "warm"), (9.05, 2.72, "blue"), (11.35, 2.80, "warm")):
        c = "#FFD9A6" if col == "warm" else "#4F8DFF"
        add_area(f"L_chev_{y}", (0, y + 0.1, z - 0.12), (0, y + 0.2, 0.0), power=150 * bright, size=1.3, color=c, shadow=False)
    # turft lane wash from pendants (warm biased)
    add_area("L_lane_wash_1", (0, 4.0, 2.6), (0, 3.6, 0), power=120 * bright, size=2.4, color="#FFE4C2", shadow=False)
    add_area("L_lane_wash_2", (0, 9.5, 2.7), (0, 9.5, 0), power=130 * bright, size=2.4, color="#FFE2BE", shadow=False)
    # linear ceiling tubes (area lights warm-white)
    for i, (cx, cy) in enumerate(((-4.35, 1.6), (-4.35, 5.0), (-4.35, 9.0), (-3.2, 12.6), (3.3, 1.6), (3.9, 6.1), (4.9, 11.9), (-3.6, 13.7))):
        add_area(f"L_tube_{i}", (cx, cy, H - 0.16), (cx, cy, 0), power=70 * bright, size=1.5, size_y=0.25, color="#FFE8CC", shadow=(i in (1, 2, 5, 6)))
    # back wall accent wash
    add_area("L_back_wall", (-2.6, L - 1.5, 2.9), (-2.6, L, 1.7), power=110 * bright, size=2.2, color="#FFE2BE", shadow=False)
    # studio chandelier lights
    add_point("L_chand_warm", (3.75, 8.4, 2.86), power=110 * bright, color="#FFD2A0", radius=0.3)
    add_point("L_chand_blue", (3.4, 8.7, 2.86), power=70 * bright, color="#3F86FF", radius=0.3)
    # mirrors side fills
    add_area("L_studio_fill", (4.6, 3.0, 2.9), (4.4, 9.0, 1.0), power=90 * bright, size=2.5, color="#FFE6CD", shadow=False)
    add_area("L_cardio_fill", (-4.6, 2.4, 2.7), (-4.2, 7.0, 1.0), power=70 * bright, size=2.5, color="#DCE8FF", shadow=False)
    # entry ambient
    add_area("L_entry", (0, 0.5, 2.6), (0, 5.0, 0.8), power=60 * bright, size=1.4, color="#FFE9D2", shadow=False)
