"""Exterior & atmosphere builders: stairwell + glass doors, Shree Mansion, Bokaro district, sky deck.
All geometry is original/procedural. Building, staircase and most city structures are APPROXIMATE
(no measured floor plan / façade photo supplied). OSM road/park data used with ODbL attribution.
"""
import bpy
import math
import os
import json
import random
from mathutils import Vector
from t3lib import (box, plane, cyl, sphere, torus, tube, beam, text_mesh, mat, std_mats, add_area, add_point,
                   add_spot, add_sun, setup_world, hex_rgb, TEX, ROOT)

R = math.radians


# ══════════════════════════════════════════════════════════════════════════════
# 1. Stairwell + glass entrance doors (world-aligned to gym entrance at y≈0, z=0)
#    Local asset: top landing z=0 (y 1.25..2.75), doors at y=2.75 facing -Y,
#    two flights descending to ground at z=-3.20 (y=-5.65).
# ══════════════════════════════════════════════════════════════════════════════
def build_stair_doors(m=None):
    m = m or std_mats()
    plaster = mat("T3_Stair_Plaster", "#C8BFAE", roughness=0.88)
    wainscot = mat("T3_Stair_Wainscot", "#2A2D33", roughness=0.6)
    terrazzo = mat("T3_Stair_Terrazzo", "#9A958A", roughness=0.52, texture="stucco.png")
    granite = mat("T3_Stair_Granite", "#26282D", roughness=0.35, coat=0.18)
    oak = mat("T3_Stair_OakSlat", "#8B5A34", roughness=0.55, texture="wood_floor.png")
    p = []
    # shaft coordinates
    sx = 1.80      # inner half width
    y_bot = -5.85
    y_door = 2.80
    z_bot = -3.20
    # ── walls (left/right, back wall behind camera open; top landing outer wall has door opening) ──
    for s in (-1, 1):
        x = s * (sx + 0.14)
        p.append(box(f"st_wall_{s}", (0.28, y_door - y_bot + 0.6, 6.9), (x, (y_bot + y_door) / 2, 0.25), plaster))
        p.append(box(f"st_wainscot_{s}", (0.035, y_door - y_bot + 0.2, 1.05), (s * (sx - 0.005), (y_bot + y_door) / 2, z_bot + 0.5), wainscot))
        p.append(box(f"st_wainscot_cap_{s}", (0.05, y_door - y_bot + 0.2, 0.04), (s * (sx - 0.012), (y_bot + y_door) / 2, z_bot + 1.03), m["steel"]))
        # wood-slat acoustic feature panels on right wall
        if s > 0:
            for k in range(18):
                yy = -4.9 + k * 0.28
                p.append(box(f"st_slat_{k}", (0.04, 0.11, 2.0), (sx - 0.025, yy, -1.85), oak, bevel=0.008))
    # end wall at door plane y_door with opening x ∈ [-0.92, 0.92], z ∈ [0, 2.44]
    p.append(box("st_doorwall_l", (sx - 0.92, 0.28, 6.6), (-(sx + 0.92) / 2, y_door + 0.14, 0.05), m["charcoal"]))
    p.append(box("st_doorwall_r", (sx - 0.92, 0.28, 6.6), ((sx + 0.92) / 2, y_door + 0.14, 0.05), m["charcoal"]))
    p.append(box("st_doorwall_head", (1.84, 0.28, 0.65), (0, y_door + 0.14, 2.76), m["charcoal"]))
    # ceiling (top landing and atrium above stairs)
    p.append(box("st_ceiling", (2 * sx + 0.6, y_door - y_bot + 0.6, 0.16), (0, (y_bot + y_door) / 2, 3.38), m["charcoal"]))
    for cy in (-4.6, -1.6, 1.4):
        p.append(box("st_ceiling_beam", (2 * sx, 0.24, 0.28), (0, cy, 3.18), m["ink"], bevel=0.02))
    # ── flights & landings ────────────────────────────────────────────────────
    N = 10
    RISE = 0.16
    RUN = 0.29
    W_STAIR = 2.90
    flights = [(-5.65, z_bot), (-1.65, z_bot + N * RISE)]
    for fi, (y0, z0) in enumerate(flights):
        for k in range(N):
            zt = z0 + (k + 1) * RISE
            yc = y0 + (k + 0.5) * RUN
            p.append(box(f"st_riser_{fi}_{k}", (W_STAIR, RUN, RISE), (0, yc, zt - RISE / 2), terrazzo))
            p.append(box(f"st_tread_{fi}_{k}", (W_STAIR + 0.03, RUN + 0.025, 0.035), (0, yc - 0.008, zt - 0.0175), granite, bevel=0.007))
            p.append(box(f"st_nosing_{fi}_{k}", (W_STAIR + 0.03, 0.018, 0.012), (0, yc - RUN / 2 - 0.012, zt - 0.004), m["steel"], bevel=0.003))
        # side stringer / skirt
        y1 = y0 + N * RUN
        for s in (-1, 1):
            p.append(beam(f"st_stringer_{fi}_{s}", (s * (W_STAIR / 2 + 0.04), y0, z0 + 0.06),
                          (s * (W_STAIR / 2 + 0.04), y1, z0 + N * RISE + 0.06), 0.075, 0.16, granite, bevel=0.012))
            # volt LED line under handrail on the left (the "light line" up the stairs)
            if s < 0:
                p.append(tube(f"st_led_{fi}", (s * (sx - 0.035), y0, z0 + 0.96),
                              (s * (sx - 0.035), y1, z0 + N * RISE + 0.96), 0.014, m["volt_emit"], vertices=8))
    # bottom lobby floor, mid landing, top landing
    p.append(box("st_bottom_floor", (2 * sx, 0.6, 0.22), (0, y_bot - 0.25, z_bot - 0.11), terrazzo))
    p.append(box("st_mid_landing", (2 * sx, 1.00, 0.22), (0, -2.15, z_bot + 1.60 - 0.11), terrazzo))
    p.append(box("st_mid_granite", (2 * sx - 0.02, 0.98, 0.025), (0, -2.15, z_bot + 1.60 - 0.012), granite))
    p.append(box("st_top_landing", (2 * sx, 1.55, 0.22), (0, 2.025, -0.11), terrazzo))
    p.append(box("st_top_granite", (2 * sx - 0.02, 1.53, 0.026), (0, 2.025, -0.013), granite))
    # landing feature borders (volt line at nosing edges)
    p.append(box("st_top_volt_edge", (2 * sx - 0.30, 0.025, 0.014), (0, 1.28, 0.007), m["volt_emit"]))
    p.append(box("st_mid_volt_edge", (2 * sx - 0.30, 0.025, 0.014), (0, -2.655, z_bot + 1.607), m["volt_emit"]))
    # ── handrails + posts ─────────────────────────────────────────────────────
    for s in (-1, 1):
        rx = s * (sx - 0.12)
        # continuous rail: bottom -> mid -> top -> onto landing
        pts = [(-5.65, z_bot + 0.94), (-2.75, z_bot + 1.60 + 0.94),
               (-1.65, z_bot + 1.60 + 0.94), (1.25, 0.94), (2.60, 0.94)]
        for a, b in zip(pts[:-1], pts[1:]):
            p.append(tube("st_rail", (rx, a[0], a[1]), (rx, b[0], b[1]), 0.026, m["steel"], vertices=14))
        for (yy, zz) in [(-5.55, z_bot), (-4.45, z_bot + RISE * 4), (-3.35, z_bot + RISE * 8),
                         (-2.0, z_bot + 1.60), (-1.45, z_bot + 1.60), (-0.35, z_bot + 1.60 + RISE * 4),
                         (0.75, z_bot + 1.60 + RISE * 8), (1.55, 0.0), (2.45, 0.0)]:
            p.append(cyl("st_rail_post", 0.018, 0.94, (rx, yy, zz + 0.47), m["darksteel"], vertices=12))
            p.append(cyl("st_rail_base", 0.048, 0.022, (rx, yy, zz + 0.011), m["steel"], vertices=16))
        # wall brackets on left
        if s < 0:
            for yy, zz in [(-4.0, z_bot + 0.7), (-0.2, z_bot + 2.3), (1.9, 0.94)]:
                p.append(tube("st_rail_bracket", (rx - 0.08, yy, zz), (rx, yy, zz), 0.016, m["darksteel"], vertices=10))
    # ── sconces & pendant lights (geometry only; lighting added at render) ────
    for (wy, wz) in ((-2.15, -0.35), (2.0, 1.45)):
        for s in (-1, 1):
            p.append(box("st_sconce_back", (0.04, 0.09, 0.55), (s * (sx - 0.02), wy, wz), m["ink"], bevel=0.01))
            p.append(box("st_sconce_led", (0.03, 0.055, 0.46), (s * (sx - 0.05), wy, wz), m["warm_emit"], bevel=0.006))
    for (py, pz) in ((-4.2, 1.4), (-1.4, 2.15), (1.5, 2.45)):
        p.append(tube("st_pendant_wire", (0, py, pz + 0.08), (0, py, 3.30), 0.005, m["ink"], vertices=8))
        p.append(cyl("st_pendant", 0.16, 0.10, (0, py, pz), m["ink"], vertices=24, bevel=0.024))
        p.append(cyl("st_pendant_glow", 0.12, 0.016, (0, py, pz - 0.052), m["warm_emit"], vertices=24))
    # ── double glass doors + sidelights + signage ─────────────────────────────
    dh = 2.40
    p.append(box("st_fr_head", (1.92, 0.14, 0.10), (0, y_door + 0.02, dh + 0.05), m["ink"], bevel=0.014))
    for s in (-1, 1):
        p.append(box("st_fr_jamb", (0.09, 0.14, dh + 0.08), (s * 0.92, y_door + 0.02, (dh + 0.08) / 2), m["ink"], bevel=0.014))
        # door leaf frame
        cx = s * 0.45
        p.append(box("st_door_top", (0.84, 0.055, 0.075), (cx, y_door + 0.02, dh - 0.038), m["ink"], bevel=0.01))
        p.append(box("st_door_bot", (0.84, 0.055, 0.11), (cx, y_door + 0.02, 0.055), m["ink"], bevel=0.01))
        for sx2 in (-1, 1):
            p.append(box("st_door_stile", (0.065, 0.055, dh), (cx + sx2 * 0.39, y_door + 0.02, dh / 2), m["ink"], bevel=0.01))
        p.append(box("st_door_rail_mid", (0.78, 0.03, 0.028), (cx, y_door + 0.02, 0.85), m["darksteel"]))
        p.append(box("st_door_glass", (0.72, 0.014, dh - 0.22), (cx, y_door + 0.02, dh / 2), m["glass"]))
        p.append(box("st_door_kick", (0.74, 0.02, 0.16), (cx, y_door - 0.012, 0.16), m["darksteel"]))
        # long steel pull handles (approach and interior side)
        hx = s * 0.10
        for side in (-1, 1):
            hy = y_door + 0.02 + side * 0.075
            p.append(tube("st_handle", (hx, hy, 0.92), (hx, hy, 1.82), 0.017, m["steel"], vertices=14))
            for hz in (1.02, 1.72):
                p.append(tube("st_handle_mount", (hx, hy, hz), (hx, y_door + 0.02, hz), 0.013, m["steel"], vertices=10))
        # glass sidelights beyond jambs
        px = s * 1.36
        p.append(box("st_side_frame", (0.76, 0.09, dh), (px, y_door + 0.02, dh / 2), m["ink"], bevel=0.012))
        p.append(box("st_side_glass", (0.64, 0.014, dh - 0.16), (px, y_door + 0.02, dh / 2), m["glass_dark"]))
        p.append(box("st_side_volt", (0.025, 0.025, dh - 0.22), (px - s * 0.33, y_door - 0.03, dh / 2), m["volt_emit"]))
    # transom glass + illuminated Club T3 sign above doors (facing -Y approach)
    p.append(box("st_transom_glass", (1.76, 0.014, 0.42), (0, y_door + 0.02, dh + 0.32), m["glass_dark"]))
    p.append(box("st_sign_panel", (2.05, 0.10, 0.46), (0, y_door + 0.04, 3.02), m["ink"], bevel=0.016))
    p.append(box("st_sign_glow", (1.90, 0.012, 0.34), (0, y_door - 0.012, 3.02), mat("T3_Sign_Backlit", "#1A1D22", emission="#1A1D22", emission_strength=0.3)))
    p.append(text_mesh("st_sign_club", "CLUB", 0.26, (-0.48, y_door - 0.025, 3.02), m["white"], font="SairaCondensed-Black.ttf", extrude=0.018, italic=0.30))
    p.append(text_mesh("st_sign_t3", "T3", 0.40, (0.02, y_door - 0.025, 3.00), m["volt_emit"], font="SairaCondensed-Black.ttf", extrude=0.02, italic=0.30))
    p.append(text_mesh("st_sign_gym", "GYM", 0.26, (0.52, y_door - 0.025, 3.02), m["white"], font="SairaCondensed-Black.ttf", extrude=0.018, italic=0.30))
    p.append(box("st_sign_line", (1.70, 0.02, 0.028), (0, y_door - 0.025, 2.78), m["volt_emit"]))
    # floor lobby branding mat
    p.append(box("st_mat", (1.5, 0.9, 0.012), (0, 2.05, 0.008), m["ink"], bevel=0.006))
    p.append(box("st_mat_line", (1.22, 0.028, 0.006), (0, 2.05, 0.016), m["volt"]))
    return p


# ══════════════════════════════════════════════════════════════════════════════
# 2. Shree Mansion / "IPEC building" (A-17, City Centre, Sector 4, Bokaro) — APPROXIMATE
#    Verified: G+ commercial block, mixed-use (ground Kisna jewellery, upper-floor coaching/education,
#    2nd floor Club T3 GYM). No measured façade photo/drawings available.
#    Front faces -Y at y=0, building body y=0..11.2, x=-7.0..7.0.
# ══════════════════════════════════════════════════════════════════════════════
def build_shree_mansion(m=None):
    m = m or std_mats()
    facade = mat("T3_Mansion_Facade", "#D4C7AF", roughness=0.88, texture="stucco.png", normal="stucco_n.png", normal_strength=0.55)
    facade2 = mat("T3_Mansion_Facade2", "#CBBEA4", roughness=0.9, texture="stucco.png")
    stone = mat("T3_Mansion_Granite", "#3A3C40", roughness=0.45, coat=0.10)
    stone_light = mat("T3_Mansion_StoneLight", "#8A8680", roughness=0.72)
    frame = mat("T3_Mansion_AluFrame", "#1C1F24", metallic=0.65, roughness=0.36)
    frame_light = mat("T3_Mansion_AluLight", "#70757C", metallic=0.55, roughness=0.34)
    pier = mat("T3_Mansion_Pier", "#DCCEB8", roughness=0.84, texture="stucco.png")
    sidewalk = mat("T3_Mansion_Sidewalk", "#94928A", roughness=0.9, texture="stucco.png")
    shop_glow = mat("T3_Shop_WarmGlow", "#FFF0D8", emission="#FFDDAA", emission_strength=2.8, roughness=0.5)
    office_glow = mat("T3_Office_Glow", "#F4F0E6", emission="#FFF2D6", emission_strength=1.4, roughness=0.5)
    gym_glow = mat("T3_Gym_WindowGlow", "#FFE6C2", emission="#FFD8A0", emission_strength=3.2, roughness=0.5)
    red_band = mat("T3_Mansion_RedBand", "#8B2F2A", roughness=0.72)
    charcoal = mat("T3_Mansion_Charcoal", "#1A1D22", roughness=0.62, metallic=0.05)
    ac_body = mat("T3_AC_Body", "#E7E4DD", roughness=0.55)
    railing = mat("T3_Railing", "#6A6D72", metallic=0.7, roughness=0.35)
    p = []
    BW, BD = 14.0, 11.2
    # floor z levels
    z0 = 0.0
    z1 = 3.85   # top of ground floor / 1st floor slab line
    z2 = 7.10   # top of 1st / 2nd (gym) floor
    z3 = 10.25  # top of 2nd / 3rd
    z4 = 13.15  # top of 3rd / 4th
    ztop = 15.65
    # main mass
    p.append(box("man_core", (BW, BD, ztop - 0.35), (0, BD/2, (ztop - 0.35)/2 + 0.30), facade, uv_tile=4.0))
    # floor slabs / bands
    for nm, z, th, ww in (("g", z0+0.18, 0.36, BW+0.30), ("s1", z1, 0.34, BW+0.34), ("s2", z2, 0.34, BW+0.34), ("s3", z3, 0.32, BW+0.30), ("s4", z4, 0.30, BW+0.26)):
        p.append(box(f"man_band_{nm}", (ww, BD + 0.24, th), (0, BD/2, z), stone, bevel=0.02))
    # parapet
    p.append(box("man_parapet_front", (BW + 0.28, 0.38, 1.10), (0, 0.14, ztop + 0.40), pier, bevel=0.02))
    p.append(box("man_parapet_back", (BW + 0.28, 0.38, 0.95), (0, BD - 0.14, ztop + 0.33), pier))
    for s in (-1, 1):
        p.append(box(f"man_parapet_side_{s}", (0.38, BD + 0.2, 1.05), (s*(BW/2 - 0.05), BD/2, ztop + 0.38), pier))
    p.append(box("man_roof", (BW, BD, 0.18), (0, BD/2, ztop + 0.28), stone))
    # vertical front piers (structural rhythm)
    pier_xs = [-BW/2 + 0.22, -3.55, -0.55, 2.55, 4.95, BW/2 - 0.22]
    for i, px in enumerate(pier_xs):
        w = 0.42 if i in (0, len(pier_xs)-1) else 0.34
        p.append(box(f"man_pier_{i}", (w, 0.55, ztop - z1 + 0.2), (px, 0.18, z1 + (ztop-z1+0.2)/2), pier, bevel=0.015))

    # ── GROUND FLOOR (jewellery showroom + stair entry) ──────────────────────
    # showroom glazing left/center: x -6.6 to 2.2
    g_bays = [(-6.70, -3.90, "shop_l"), (-3.55, -0.75, "shop_m"), (-0.45, 2.25, "shop_r")]
    for i,(x0,x1,tag) in enumerate(g_bays):
        cx, w = (x0+x1)/2, x1-x0
        p.append(box(f"man_{tag}_glass", (w-0.10, 0.04, 2.70), (cx, -0.05, 1.72), m["glass_dark"]))
        p.append(box(f"man_{tag}_glow", (w-0.22, 0.03, 2.45), (cx, -0.06, 1.72), shop_glow))
        p.append(box(f"man_{tag}_frame_t", (w, 0.14, 0.14), (cx, -0.07, 3.10), frame))
        p.append(box(f"man_{tag}_frame_b", (w, 0.14, 0.22), (cx, -0.07, 0.52), frame))
        for mx in (x0+0.04, cx, x1-0.04):
            p.append(box(f"man_{tag}_mul_{mx}", (0.07, 0.14, 2.62), (mx, -0.07, 1.82), frame))
        # neutral fascia (no third-party name)
        p.append(box(f"man_{tag}_fascia", (w+0.08, 0.16, 0.62), (cx, -0.13, 3.50), charcoal, bevel=0.012))
        p.append(box(f"man_{tag}_fascia_line", (w-0.25, 0.02, 0.025), (cx, -0.215, 3.28), frame_light))
    # jewellery display pedestals (neutral, no branding)
    for dx in (-5.3, -4.3, -2.2, -1.2):
        p.append(cyl("man_disp_pedestal", 0.20, 0.82, (dx, 0.55, 0.90), m["cream"], vertices=16))
        p.append(sphere("man_disp_item", 0.08, (dx, 0.55, 1.40), m["yellow"], segments=12, rings=6))

    # recessed entry / stair lobby at right front (x 2.85..4.95)
    ex = 3.90
    p.append(box("man_entry_recess", (2.10, 1.1, 3.25), (ex, 0.55, 1.95), m["ink"]))
    p.append(box("man_entry_frame", (1.85, 0.14, 2.75), (ex, 0.01, 1.42), frame, bevel=0.014))
    p.append(box("man_entry_glass", (1.68, 0.04, 2.55), (ex, 0.0, 1.34), m["glass"]))
    p.append(box("man_entry_glow", (1.55, 0.04, 2.30), (ex, 0.70, 1.34), mat("T3_Entry_InnerGlow", "#FFE2B8", emission="#FFD8A0", emission_strength=1.6)))
    for s in (-1,1):
        p.append(tube("man_entry_handle", (ex + s*0.12, -0.09, 0.95), (ex + s*0.12, -0.09, 1.70), 0.018, m["steel"], vertices=12))
    for k in range(3):
        p.append(box(f"man_step_{k}", (2.35, 0.34, 0.14), (ex, -0.86 + k*0.34, 0.07 + k*0.14), stone, bevel=0.01))
    p.append(box("man_entry_landing", (2.35, 0.38, 0.42), (ex, 0.18, 0.21), stone))
    # "2nd Floor Club T3 GYM" neutral small wayfinding plaque (client brand only)
    p.append(box("man_way_panel", (0.85, 0.05, 0.32), (5.55, -0.15, 2.0), charcoal, bevel=0.01))
    p.append(text_mesh("man_way_t3", "T3", 0.16, (5.63, -0.18, 2.06), m["volt_emit"], font="SairaCondensed-Black.ttf", extrude=0.01, italic=0.25))
    p.append(text_mesh("man_way_gym", "GYM", 0.10, (5.43, -0.18, 2.06), m["white"], font="SairaCondensed-Black.ttf", extrude=0.008, italic=0.25))
    p.append(text_mesh("man_way_2f", "2ND FLOOR", 0.055, (5.53, -0.18, 1.90), m["white"], font="SairaCondensed-Bold.ttf", extrude=0.006))

    # rightmost narrow shop/bay
    p.append(box("man_shop3_glass", (1.55, 0.04, 2.55), (6.05, -0.05, 1.72), m["glass_dark"]))
    p.append(box("man_shop3_glow", (1.35, 0.03, 2.25), (6.05, -0.04, 1.72), shop_glow))
    p.append(box("man_shop3_frame", (1.75, 0.14, 2.75), (6.05, -0.07, 1.72), frame))

    # ── 1st FLOOR (coaching / education / offices — neutral, no third-party name) ──
    # red/oxblood signage band across front (neutral)
    p.append(box("man_f1_signband", (BW - 0.8, 0.18, 0.72), (0, -0.12, z1 + 0.62), red_band, bevel=0.01))
    p.append(box("man_f1_signband_trim", (BW - 0.8, 0.04, 0.04), (0, -0.22, z1 + 0.24), frame_light))
    p.append(box("man_f1_signband_trim2", (BW - 0.8, 0.04, 0.04), (0, -0.22, z1 + 0.98), frame_light))
    # neutral small lightboxes on signband (no text)
    for bx in (-3.6, 0.0, 3.6):
        p.append(box("man_f1_lightbox", (2.4, 0.05, 0.46), (bx, -0.22, z1 + 0.62), mat("T3_F1_Lightbox", "#F2E6D6", emission="#FFEFD8", emission_strength=0.8)))
        p.append(box("man_f1_lightbox_frame", (2.52, 0.10, 0.56), (bx, -0.20, z1 + 0.62), frame))
    # windows above signband
    w1_y = -0.05
    w1_centers = [(-5.10, 2.0), (-2.35, 1.65), (0.15, 1.65), (2.75, 1.65), (5.40, 1.8)]
    for i, (wx, ww) in enumerate(w1_centers):
        wz = z1 + 2.05
        p.append(box(f"man_w1_frame_{i}", (ww + 0.14, 0.16, 1.95), (wx, w1_y, wz), frame))
        p.append(box(f"man_w1_glass_{i}", (ww, 0.03, 1.78), (wx, w1_y + 0.04, wz), m["glass"]))
        p.append(box(f"man_w1_glow_{i}", (ww - 0.08, 0.02, 1.62), (wx, w1_y - 0.06, wz), office_glow if i % 2 == 0 else m["glass_dark"]))
        p.append(box(f"man_w1_sill_{i}", (ww + 0.28, 0.28, 0.10), (wx, w1_y - 0.10, z1 + 1.06), stone_light, bevel=0.01))
        p.append(box(f"man_w1_mull_{i}", (0.06, 0.10, 1.80), (wx, w1_y - 0.02, wz), frame))

    # ── 2nd FLOOR (Club T3 GYM) — hero frontage ──────────────────────────────
    # dark cladding spandrel below and around gym glazing
    p.append(box("man_gym_spandrel", (BW - 0.5, 0.22, 0.95), (0, -0.08, z2 + 0.52), charcoal, bevel=0.01))
    p.append(box("man_gym_topband", (BW - 0.5, 0.22, 0.55), (0, -0.08, z3 - 0.28), charcoal, bevel=0.01))
    # continuous curtain-wall glazing
    cw_y = -0.09
    for i in range(5):
        wx = -4.76 + i * 2.38
        p.append(box(f"man_cw_frame_{i}", (2.30, 0.18, 2.45), (wx, cw_y, z2 + 1.95), frame))
        p.append(box(f"man_cw_glass_{i}", (2.14, 0.03, 2.28), (wx, cw_y + 0.08, z2 + 1.95), m["glass"]))
        p.append(box(f"man_cw_glow_{i}", (2.08, 0.03, 2.18), (wx, cw_y - 0.06, z2 + 1.95), gym_glow))
        # visible interior ceiling chevrons/fan silhouettes (no people)
        p.append(box(f"man_cw_chev_a_{i}", (0.62, 0.02, 0.035), (wx - 0.28, cw_y - 0.08, z2 + 2.72), m["warm_emit"], rot=(0, R(-12), 0)))
        p.append(box(f"man_cw_chev_b_{i}", (0.62, 0.02, 0.035), (wx + 0.28, cw_y - 0.08, z2 + 2.72), m["warm_emit"], rot=(0, R(12), 0)))
        p.append(box(f"man_cw_fan_{i}", (0.75, 0.02, 0.035), (wx, cw_y - 0.08, z2 + 2.88), m["ink"], rot=(0, 0, R(18 + i * 22))))
        # mullions
        p.append(box(f"man_cw_mull_{i}", (0.08, 0.20, 2.45), (wx - 1.12, cw_y - 0.01, z2 + 1.95), frame))
        p.append(box(f"man_cw_mullb_{i}", (0.08, 0.20, 2.45), (wx + 1.12, cw_y - 0.01, z2 + 1.95), frame))
    # blue accent glow strip under gym floor slab
    p.append(box("man_gym_blue_strip", (BW - 1.2, 0.05, 0.05), (0, -0.24, z2 - 0.02), mat("T3_Gym_BlueStrip", "#5AA7FF", emission="#4F96FF", emission_strength=4.0)))
    # Club T3 GYM hero sign mounted on spandrel/band
    p.append(box("man_sign_back", (8.8, 0.20, 0.95), (0, cw_y - 0.06, z3 + 0.45), m["ink"], bevel=0.02))
    p.append(box("man_sign_face", (8.5, 0.03, 0.80), (0, cw_y - 0.17, z3 + 0.45), mat("T3_Sign_Panel", "#101318", emission="#141820", emission_strength=0.5)))
    p.append(text_mesh("man_sign_club", "CLUB", 0.56, (-2.55, cw_y - 0.20, z3 + 0.45), m["white"], font="SairaCondensed-Black.ttf", extrude=0.03, italic=0.30))
    p.append(text_mesh("man_sign_t3", "T3", 0.88, (-0.05, cw_y - 0.20, z3 + 0.43), m["volt_emit"], font="SairaCondensed-Black.ttf", extrude=0.035, italic=0.30))
    p.append(text_mesh("man_sign_gym", "GYM", 0.56, (2.35, cw_y - 0.20, z3 + 0.45), m["white"], font="SairaCondensed-Black.ttf", extrude=0.03, italic=0.30))
    p.append(box("man_sign_line", (8.0, 0.04, 0.04), (0, cw_y - 0.20, z3 + 0.06), m["volt_emit"]))
    # projecting blade sign (right corner)
    p.append(box("man_blade_arm", (0.10, 1.25, 0.10), (BW/2 - 0.2, -0.55, z2 + 2.8), m["ink"]))
    p.append(box("man_blade_panel", (1.0, 0.12, 1.65), (BW/2 - 0.85, -0.95, z2 + 2.7), m["ink"], bevel=0.02))
    p.append(text_mesh("man_blade_t3", "T3", 0.72, (BW/2 - 0.85, -1.03, z2 + 2.98), m["volt_emit"], font="SairaCondensed-Black.ttf", extrude=0.025, italic=0.28))
    p.append(text_mesh("man_blade_gym", "GYM", 0.28, (BW/2 - 0.85, -1.03, z2 + 2.28), m["white"], font="SairaCondensed-Black.ttf", extrude=0.018, italic=0.25))

    # ── 3rd / 4th FLOORS (offices/residential mix, beige, window grid) ────────
    for floor_i, (zbase, zname) in enumerate(((z3, "f3"), (z4, "f4"))):
        for i, wx in enumerate((-5.0, -2.5, 0.0, 2.5, 5.0)):
            ww = 1.55
            wh = 1.65
            wz = zbase + 1.55
            p.append(box(f"man_{zname}_win_frame_{i}", (ww+0.16, 0.16, wh+0.16), (wx, -0.05, wz), frame))
            p.append(box(f"man_{zname}_win_glass_{i}", (ww, 0.03, wh), (wx, -0.01, wz), m["glass_dark"]))
            p.append(box(f"man_{zname}_win_glow_{i}", (ww-0.12, 0.02, wh-0.16), (wx, -0.04, wz),
                         mat("T3_Room_Glow_Warm", "#FFE8C8", emission="#FFDCA8", emission_strength=0.9) if (i+floor_i)%3==0 else m["glass_dark"]))
            p.append(box(f"man_{zname}_sill_{i}", (ww+0.30, 0.26, 0.10), (wx, -0.12, zbase + 0.68), stone_light))
            # AC outdoor unit under some windows
            if (i + floor_i) % 2 == 0:
                p.append(box(f"man_{zname}_ac_{i}", (0.72, 0.28, 0.52), (wx + 0.35, -0.22, zbase + 0.45), ac_body, bevel=0.02))
                p.append(cyl(f"man_{zname}_acfan_{i}", 0.16, 0.02, (wx + 0.35, -0.37, 0.45 + zbase), m["darksteel"], vertices=12, rot=(R(90),0,0)))
        # horizontal lintel line
        p.append(box(f"man_{zname}_lintel", (BW - 0.4, 0.10, 0.12), (0, -0.12, zbase + 0.72), stone_light))
        # balcony railing suggestion on 3rd floor center
        if floor_i == 0:
            for rx in (-0.7, -0.35, 0.0, 0.35, 0.7):
                p.append(cyl(f"man_f3_rail_{rx}", 0.015, 0.85, (rx, -0.42, zbase + 0.55), railing, vertices=8))
            p.append(tube("man_f3_rail_top", (-0.75, -0.42, zbase + 0.98), (0.75, -0.42, zbase + 0.98), 0.018, railing, vertices=8))

    # side elevation windows (right side)
    for floor_i, zbase in enumerate((z1, z2, z3, z4)):
        for j in range(2):
            wy = 2.6 + j * 3.4
            wz = zbase + 1.65
            p.append(box(f"man_side_win_{floor_i}_{j}", (0.05, 1.8, 1.45), (BW/2 + 0.02, wy, wz), m["glass_dark"]))
            p.append(box(f"man_side_frame_{floor_i}_{j}", (0.10, 1.94, 1.58), (BW/2 + 0.01, wy, wz), frame))
    # left side simpler
    for j in range(3):
        p.append(box(f"man_lside_win_{j}", (0.05, 1.4, 1.2), (-BW/2 - 0.02, 3.0 + j*2.8, z2 + 0.2), m["glass_dark"]))

    # rooftop stair bulkhead + water tanks + dish
    p.append(box("man_bulkhead", (3.2, 3.8, 2.3), (3.8, 7.4, ztop + 1.45), facade2))
    p.append(box("man_bulkhead_door", (0.9, 0.06, 1.9), (2.2, 5.52, ztop + 1.25), frame))
    p.append(box("man_bulkhead_cap", (3.45, 4.05, 0.18), (3.8, 7.4, ztop + 2.64), stone))
    for i,(tx,ty) in enumerate(((-4.2, 8.4), (-2.6, 8.6), (-1.0, 8.2))):
        p.append(cyl("man_watertank", 0.72, 1.35, (tx, ty, ztop + 0.95), mat("T3_Tank_Black", "#1E2228", roughness=0.72), vertices=20, bevel=0.05))
        p.append(cyl("man_watertank_lid", 0.76, 0.10, (tx, ty, ztop + 1.67), m["darksteel"], vertices=20))
    # small dish/antenna
    p.append(cyl("man_dish_pole", 0.04, 1.8, (-5.2, 6.0, ztop + 1.18), m["steel"], vertices=8))
    p.append(sphere("man_dish", 0.45, (-5.2, 5.85, ztop + 2.1), m["offwhite"], segments=12, rings=8, scale=(1,0.35,1)))

    # ── street / context ─────────────────────────────────────────────────────
    p.append(box("man_sidewalk", (BW + 10.0, 4.6, 0.16), (0, -2.3, -0.08), sidewalk, uv_tile=2.2))
    for i in range(8): p.append(box(f"man_paver_{i}", (BW+10.0, 0.02, 0.005), (0, -0.2 - i*0.55, 0.003), m["charcoal"]))
    p.append(box("man_kerb", (BW + 10.0, 0.18, 0.22), (0, -4.65, -0.03), m["offwhite"], bevel=0.02))
    p.append(box("man_road", (BW + 28.0, 8.5, 0.10), (0, -9.0, -0.16), m["asphalt"]))
    for i in range(6): p.append(box(f"man_road_line_{i}", (1.8, 0.14, 0.006), (-12.5 + i*5.0, -8.8, -0.108), m["offwhite"]))
    # trees
    for i, tx in enumerate((-9.0, 9.0)):
        p.append(box("man_tree_pit", (1.2, 1.2, 0.04), (tx, -1.8, 0.012), m["charcoal"]))
        p.append(cyl("man_tree_trunk", 0.11, 2.0, (tx, -1.8, 1.0), mat("T3_Tree_Trunk", "#5A4734", roughness=0.92), vertices=10))
        for k,(dx,dy,dz,rr) in enumerate(((0,0,2.7,0.9),(-0.45,0.15,2.35,0.62),(0.4,-0.2,2.45,0.62),(0.05,0.32,3.05,0.55))):
            p.append(sphere(f"man_tree_c_{i}_{k}", rr, (tx+dx, -1.8+dy, dz), mat("T3_Tree_Foliage", "#3E6D3A", roughness=0.92), segments=12, rings=8, scale=(1,1,0.85)))
    # street lamp
    p.append(cyl("man_lamp_pole", 0.065, 5.4, (-7.8, -4.0, 2.65), m["darksteel"], vertices=12))
    p.append(beam("man_lamp_arm", (-7.8, -4.0, 5.25), (-6.9, -4.0, 5.38), 0.08, 0.08, m["darksteel"]))
    p.append(box("man_lamp_head", (0.46, 0.22, 0.09), (-6.75, -4.0, 5.36), m["ink"], bevel=0.02))
    p.append(box("man_lamp_glow", (0.36, 0.16, 0.02), (-6.75, -4.0, 5.30), m["warm_emit"]))
    # parked two-wheelers suggestion (simple, no brands)
    for i,(bx,by,rot) in enumerate(((-5.5,-2.8,15),( -4.6,-2.9,-10),(4.8,-2.7,20))):
        p.append(cyl(f"man_bike_wheel_f_{i}", 0.28, 0.08, (bx, by-0.45, 0.28), m["ink"], vertices=12, rot=(0,R(90),R(rot))))
        p.append(cyl(f"man_bike_wheel_r_{i}", 0.28, 0.08, (bx, by+0.45, 0.28), m["ink"], vertices=12, rot=(0,R(90),R(rot))))
        p.append(box(f"man_bike_body_{i}", (0.22, 0.85, 0.35), (bx, by, 0.62), mat("T3_Bike_"+str(i), "#2A2D35" if i!=1 else "#8A1E1E", roughness=0.5, metallic=0.3), rot=(0,0,R(rot))))
    return p

# ══════════════════════════════════════════════════════════════════════════════
# 3. Bokaro Sector 4 district (OSM ODbL road/park data + procedural fill)
# ══════════════════════════════════════════════════════════════════════════════
def build_bokaro_city(m=None):
    m = m or std_mats()
    osm_path = os.path.join(ROOT, "refs", "city", "osm_bokaro_sector4_600m.json")
    with open(osm_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    lat0, lng0 = 23.6683294, 86.1423326
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in data["elements"] if e["type"] == "node"}

    def xy(lat, lon):
        return ((lon - lng0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 110540)

    roads = []
    areas = []
    for e in data["elements"]:
        if e["type"] != "way":
            continue
        pts = [xy(*nodes[n]) for n in e.get("nodes", []) if n in nodes]
        if len(pts) < 2:
            continue
        t = e.get("tags", {})
        if "highway" in t:
            hw = t["highway"]
            width = 9.0 if hw == "secondary" else (6.0 if hw == "residential" else 5.0)
            roads.append((pts, width, hw, t.get("name")))
        elif any(k in t for k in ("leisure", "landuse", "natural", "water")):
            areas.append((pts, t))
    p = []
    # ground disc radius 640m (urban plain + green outskirts)
    ground = mat("T3_City_Ground", "#6C7355", roughness=0.96)
    urban = mat("T3_City_UrbanBase", "#8A8578", roughness=0.95)
    asphalt = mat("T3_City_Asphalt", "#303237", roughness=0.93)
    shoulder = mat("T3_City_Shoulder", "#585752", roughness=0.92)
    marking = mat("T3_City_RoadMark", "#D9D6C8", roughness=0.8)
    park = mat("T3_City_Park", "#3C6B3A", roughness=0.96)
    water = mat("T3_City_Water", "#2C5A72", roughness=0.22, metallic=0.1)
    # ground circle built as cylinder (radius 640, depth 0.4)
    p.append(cyl("city_ground", 640, 0.5, (0, 0, -0.28), ground, vertices=96, smooth=False))
    p.append(cyl("city_urban_core", 235, 0.08, (0, 0, -0.01), urban, vertices=72, smooth=False))
    # OSM polygons (clip to 640m)
    for i, (pts, t) in enumerate(areas):
        if max(math.hypot(x, y) for x, y in pts) > 700:
            continue
        if len(pts) < 3:
            continue
        cx = sum(q[0] for q in pts) / len(pts); cy = sum(q[1] for q in pts) / len(pts)
        w = max(q[0] for q in pts) - min(q[0] for q in pts)
        h = max(q[1] for q in pts) - min(q[1] for q in pts)
        if w < 5 or h < 5:
            continue
        m_poly = water if ("water" in t or "waterway" in t or "pond" in str(t)) else (
            park if ("leisure" in t or "forest" in str(t.get("landuse", ""))) else urban)
        p.append(box(f"city_osm_area_{i}", (min(w, 400), min(h, 400), 0.04), (cx, cy, 0.025), m_poly))
    # road ribbons + centre dashes
    seg_count = 0
    for ri, (pts, width, hw, name) in enumerate(roads):
        for a, b in zip(pts[:-1], pts[1:]):
            ax, ay = a; bx, by = b
            dx, dy = bx - ax, by - ay
            ln = math.hypot(dx, dy)
            if ln < 0.2 or math.hypot((ax + bx) / 2, (ay + by) / 2) > 660:
                continue
            ang = math.atan2(dy, dx)
            cx, cy = (ax + bx) / 2, (ay + by) / 2
            p.append(box(f"city_road_sh_{seg_count}", (ln + 0.6, width + 1.2, 0.05), (cx, cy, 0.03), shoulder, rot=(0, 0, ang)))
            p.append(box(f"city_road_{seg_count}", (ln + 0.3, width, 0.06), (cx, cy, 0.065), asphalt, rot=(0, 0, ang)))
            if hw == "secondary":
                for k in range(max(1, int(ln // 9))):
                    t = (k + 0.5) / max(1, int(ln // 9))
                    p.append(box(f"city_dash_{seg_count}_{k}", (2.2, 0.16, 0.01),
                                 (ax + dx * t, ay + dy * t, 0.102), marking, rot=(0, 0, ang)))
            seg_count += 1
    # road-distance helper (for keeping buildings off roads)
    def dist_to_roads(x, y):
        best = 1e9; best_w = 6.0
        for pts, width, _, _ in roads:
            for a, b in zip(pts[:-1], pts[1:]):
                ax, ay = a; bx, by = b
                dx, dy = bx - ax, by - ay
                L2 = dx * dx + dy * dy
                if L2 < 0.01:
                    continue
                t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / L2))
                px, py = ax + t * dx, ay + t * dy
                d = math.hypot(x - px, y - py) - width / 2
                if d < best:
                    best = d; best_w = width
                if d < -3:
                    return d, best_w
        return best, best_w

    # procedural city buildings
    rng = random.Random(404)
    wall_mats = [mat("T3_City_Wall_A", "#D6C9B2", roughness=0.9), mat("T3_City_Wall_B", "#C6B297", roughness=0.9),
                 mat("T3_City_Wall_C", "#E1D8C7", roughness=0.9), mat("T3_City_Wall_D", "#A5A8AA", roughness=0.88),
                 mat("T3_City_Wall_E", "#C4875B", roughness=0.9)]
    roof = mat("T3_City_Roof", "#4E5054", roughness=0.9)
    tank = mat("T3_City_WaterTank", "#23262B", roughness=0.75)
    awning_cols = [mat("T3_City_Awning_Red", "#B63A2F", roughness=0.8), mat("T3_City_Awning_Blue", "#2F6BB5", roughness=0.8),
                   mat("T3_City_Awning_Orange", "#E28632", roughness=0.8), mat("T3_City_Awning_Green", "#3E7D32", roughness=0.8)]
    dark_win = mat("T3_City_Window", "#323B47", roughness=0.18, metallic=0.45)
    warm_win = mat("T3_City_WindowLit", "#FFD6A0", emission="#FFC98A", emission_strength=0.45, roughness=0.3)
    tree_trunk = mat("T3_City_TreeTrunk", "#5B4734", roughness=0.95)
    tree_crown = mat("T3_City_TreeCrown", "#3D6C39", roughness=0.95)
    lamp_glow = mat("T3_City_LampGlow", "#FFE0AF", emission="#FFD08E", emission_strength=5.0)
    pole = mat("T3_City_Pole", "#3C4048", metallic=0.6, roughness=0.5)
    placed = []
    step = 19
    idx = 0
    for gx in range(-580, 581, step):
        for gy in range(-580, 581, step):
            x = gx + rng.uniform(-5, 5)
            y = gy + rng.uniform(-5, 5)
            r = math.hypot(x, y)
            if r > 585:
                continue
            # hero plot and surrounding breathing room
            if abs(x) < 20 and abs(y) < 19:
                continue
            d, rw = dist_to_roads(x, y)
            if d < 3.2:
                continue
            # avoid known park / commercial / pitch polygons (approx center boxes)
            if (-90 < x < 230 and -270 < y < -140):  # BSL cricket ground area
                continue
            if (80 < x < 240 and -320 < y < -70):
                continue
            if (-1200 < x < -40 and -520 < y < 1840 and x < -20 and y > 0 and d > 12 and r > 300):
                # cooling pond direction (north-west outskirts) — fine to leave sparse
                if rng.random() < 0.55:
                    continue
            density = 0.62 if r < 180 else (0.44 if r < 340 else 0.26)
            if rng.random() > density:
                continue
            bw = rng.uniform(7.0, 14.0)
            bd = rng.uniform(6.5, 12.0)
            if d < 7 and bw > 12:
                bw = 10.0
            if any(abs(x - qx) < (bw + qw) * 0.5 - 1 and abs(y - qy) < (bd + qd) * 0.5 - 1 for qx, qy, qw, qd in placed):
                continue
            # rotation loosely aligned to nearest road segment
            ang = rng.choice([0, 0, 0, R(90)]) if r > 120 else rng.choice([0, R(90), R(-8), R(7)])
            floors = rng.choices([1, 2, 3, 4], weights=[0.18, 0.46, 0.28, 0.08])[0]
            height = 3.4 + floors * 3.1 + rng.uniform(-0.3, 0.6)
            wall = rng.choice(wall_mats)
            p.append(box(f"city_b_{idx}", (bw, bd, height), (x, y, height / 2 + 0.05), wall, rot=(0, 0, ang)))
            p.append(box(f"city_b_roof_{idx}", (bw + 0.35, bd + 0.35, 0.26), (x, y, height + 0.14), roof, rot=(0, 0, ang)))
            p.append(box(f"city_b_parapet_{idx}", (bw + 0.2, bd + 0.2, 0.30), (x, y, height + 0.42), wall, rot=(0, 0, ang))) if floors > 1 else None
            if rng.random() < 0.45:
                p.append(cyl(f"city_b_tank_{idx}", 0.55, 0.95, (x + rng.uniform(-2, 2), y + rng.uniform(-2, 2), height + 0.85), tank, vertices=10))
            # facade banding / windows on the face toward road or camera
            if floors >= 2:
                for fl in range(1, floors + 1):
                    wz = 1.6 + (fl - 1) * 3.1
                    for k in range(max(1, int(bw // 2.6))):
                        wx = x - bw / 2 + 1.3 + k * 2.5
                        wm = warm_win if rng.random() < 0.28 else dark_win
                        p.append(box(f"city_b_win_{idx}_{fl}_{k}", (1.05, 0.05, 1.25), (wx, y - bd / 2 - 0.03, wz), wm, rot=(0, 0, ang)))
            if d < 8 and rng.random() < 0.40:
                p.append(box(f"city_b_awning_{idx}", (bw * 0.85, 0.75, 0.12), (x, y - bd / 2 - 0.35, 2.90), rng.choice(awning_cols), rot=(0, 0, ang)))
            placed.append((x, y, bw, bd))
            idx += 1
    # trees along roads + scattered
    t_idx = 0
    for ri, (pts, width, hw, name) in enumerate(roads):
        if hw not in ("secondary", "residential"):
            continue
        for a, b in zip(pts[:-1], pts[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            if ln < 8 or math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) > 480:
                continue
            nx, ny = -dy / ln, dx / ln
            count = int(ln // 26)
            for k in range(count):
                t = (k + 0.5) / max(1, count)
                for side in (-1, 1):
                    tx = a[0] + dx * t + nx * side * (width / 2 + 1.9)
                    ty = a[1] + dy * t + ny * side * (width / 2 + 1.9)
                    if math.hypot(tx, ty) > 480 or (abs(tx) < 19 and abs(ty) < 18):
                        continue
                    if rng.random() > 0.44:
                        continue
                    th = rng.uniform(2.0, 3.4)
                    p.append(cyl(f"city_tree_t_{t_idx}", 0.09, th, (tx, ty, th / 2), tree_trunk, vertices=6))
                    p.append(sphere(f"city_tree_c_{t_idx}", rng.uniform(1.0, 1.55), (tx, ty, th + 0.55), tree_crown, segments=8, rings=5, scale=(1, 1, 0.82)))
                    t_idx += 1
    # street lights on secondary roads
    for ri, (pts, width, hw, name) in enumerate(roads):
        if hw != "secondary":
            continue
        for a, b in zip(pts[:-1], pts[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            if ln < 15:
                continue
            nx, ny = -dy / ln, dx / ln
            for k in range(int(ln // 38)):
                t = (k + 0.5) / max(1, int(ln // 38))
                lx = a[0] + dx * t + nx * (width / 2 + 1.1)
                ly = a[1] + dy * t + ny * (width / 2 + 1.1)
                if math.hypot(lx, ly) > 450 or (abs(lx) < 18 and abs(ly) < 18):
                    continue
                p.append(cyl("city_lamp_pole", 0.06, 5.4, (lx, ly, 2.7), pole, vertices=8))
                p.append(box("city_lamp_head", (0.35, 0.18, 0.08), (lx, ly, 5.42), lamp_glow))
    return p


# ══════════════════════════════════════════════════════════════════════════════
# 4. Sky atmosphere: gradient dome + layered cloud cards (golden hour)
# ══════════════════════════════════════════════════════════════════════════════
def _cloud_material(name, tex_name, emission=0.35):
    m = bpy.data.materials.new(name)
    nt, bsdf = _ensure_nodes(m)
    pth = os.path.join(TEX, tex_name)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(pth, check_existing=True)
    tex.location = (-420, 200)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Alpha" in bsdf.inputs:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    bsdf.inputs["Roughness"].default_value = 1.0
    try:
        m.surface_render_method = "BLENDED"
        m.use_transparency_overlap = False
        m.use_backface_culling = False
    except Exception:
        pass
    return m


def _ensure_nodes(mat_obj):
    try:
        mat_obj.use_nodes = True
    except Exception:
        pass
    nt = mat_obj.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.get("Material Output") or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    return nt, bsdf


def build_sky_deck(m=None):
    """Golden-hour sky dome (baked gradient + horizon glow) with layered, feathered cloud cards.

    Every cloud texture fades to alpha=0 before its card border, so overlapping cards never
    show seams. Sun direction (azimuth 108°, elevation ~10°) matches the glow baked into
    sky_golden_hour.png at u=0.30.
    """
    p = []
    dome_c = (0.0, 0.0, -60.0)

    # ── gradient dome ────────────────────────────────────────────────────────
    sky_tex = bpy.data.materials.new("T3_Sky_Gradient")
    nt, bsdf = _ensure_nodes(sky_tex)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(TEX, "sky_golden_hour.png"), check_existing=True)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 0.80
    bsdf.inputs["Roughness"].default_value = 1.0
    try:
        sky_tex.use_backface_culling = False
    except Exception:
        pass
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=900, location=dome_c)
    dome = bpy.context.active_object
    dome.name = "sky_dome"
    dome.data.materials.append(sky_tex)
    for poly in dome.data.polygons:
        poly.use_smooth = True
    uv = dome.data.uv_layers.active.data
    for poly in dome.data.polygons:
        for li in poly.loop_indices:
            co = dome.data.vertices[dome.data.loops[li].vertex_index].co
            z_norm = max(0.0, min(1.0, co.z / 900.0))
            v = 0.04 + z_norm * 0.96  # low = warm horizon (image bottom), high = deep zenith
            u = (math.atan2(co.y, co.x) / (2 * math.pi)) % 1.0
            uv[li].uv = (u, v)
    p.append(dome)

    # ── sun disc + radial halo sprite along azimuth 108°, elevation 10° ─────
    az, el = math.radians(108.0), math.radians(10.0)
    sdir = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
    sun_pos = Vector(dome_c) + sdir * 560
    p.append(sphere("sky_sun_disc", 11.0, tuple(sun_pos),
                    mat("T3_Sun_Disc", "#FFF4D8", emission="#FFE9C2", emission_strength=5.5, roughness=1.0),
                    segments=24, rings=12))
    halo = mat("T3_Sun_Halo", "#FFD08A", emission="#FFC27A", emission_strength=3.2, alpha=1.0)
    hnt, hbsdf = _ensure_nodes(halo)
    htex = hnt.nodes.new("ShaderNodeTexImage")
    htex.image = bpy.data.images.load(os.path.join(TEX, "sun_halo.png"), check_existing=True)
    hnt.links.new(htex.outputs["Color"], hbsdf.inputs["Base Color"])
    hnt.links.new(htex.outputs["Color"], hbsdf.inputs["Emission Color"])
    hnt.links.new(htex.outputs["Alpha"], hbsdf.inputs["Alpha"])
    hbsdf.inputs["Emission Strength"].default_value = 1.6
    try:
        halo.surface_render_method = "BLENDED"
        halo.use_transparency_overlap = False
        halo.use_backface_culling = False
    except Exception:
        pass
    halo_pos = Vector(dome_c) + sdir * 545
    p.append(plane("sky_sun_halo", 95.0, 95.0, tuple(halo_pos), halo, rot=(R(90), 0, 0)))

    # ── layered cloud cards: (texture, (x, y, z), width, height, emission) ───
    cards = [
        ("cloud_bank_b.png", (-90, 540, 82), 1000, 390, 0.60),        # far horizon bank behind the sun
        ("cloud_wisp.png", (-170, 430, 200), 780, 240, 0.68),         # high wisps catching last light
        ("cloud_wisp_flip.png", (300, 410, 150), 520, 180, 0.66),     # high wisps right
        ("cloud_bank_a.png", (-340, 350, 28), 560, 250, 0.60),        # left cumulus tower
        ("cloud_bank_a_flip.png", (330, 360, 34), 540, 240, 0.60),    # right cumulus
        ("cloud_bank_b_flip.png", (440, 245, -22), 470, 210, 0.50),   # low right bank
        ("cloud_bank_b.png", (-440, 225, -28), 450, 200, 0.50),       # low left bank
        ("cloud_bank_a_flip.png", (84, 205, 104), 300, 140, 0.64),    # mid puff above horizon
        ("cloud_bank_a.png", (-40, 150, -54), 380, 170, 0.54),        # near foreground cloud (dive layer)
    ]
    for i, (tex_name, loc, w, h, em) in enumerate(cards):
        cm = _cloud_material(f"T3_Cloud_{i}_{tex_name.replace('.png', '')}_mat", tex_name, emission=em)
        obj = plane(f"cloud_{i}_{tex_name.replace('.png', '')}", w, h, loc, cm, rot=(R(90), 0, 0))
        p.append(obj)
    return p
