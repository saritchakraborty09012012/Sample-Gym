"""Night facade of Shree Mansion (Club T3 GYM building) - levels bottom -> top exactly as the
owner's night street photo reads: jewellery showroom bays + stair lobby, deep navy KISNA fascia with
fairy-light strands, charcoal band with backlit CLUB T3 GYM box sign, lit gym window row with blue neon
chevrons / crosses, warm bulbs, white ceiling fans, maroon IPEC board, white-framed dark window row,
thick cream chajja, dark upper storey + parapet + rooftop tanks. Front faces -Y at y ~ -0.4."""
import math
import random

from t3lib import box, plane, cyl, sphere, torus, tube, beam, text_mesh, mat, place, std_mats
from t3_mansion_util import tex_mat, quad, front_panel, side_panel_x, wire

R = math.radians
BW = 15.6
HALF = 7.8
BD = 11.0
Z_GF = 3.05
Z_FAS = 5.05
Z_BAND = 6.42
Z_GYM = 8.32
Z_IPEC = 9.44
Z_WALL1 = 9.66
Z_WIN1 = 11.55
Z_CHAJ_TOP = 12.65
Z_CORE_TOP = 15.85
Z_PARAPET = 16.72
SIDE = 7.72  # side wall plane x

BAYS = [(-7.30, -4.55, "a"), (-4.13, -1.38, "b"), (-0.96, 1.79, "c"), (2.21, 4.96, "d")]
PILLARS = [(-7.55, 0.50), (-4.34, 0.42), (-1.17, 0.42), (2.00, 0.42), (5.17, 0.42)]
LOBBY_X0, LOBBY_X1 = 5.38, 7.38
RC_PIER_X, RC_PIER_W = 7.59, 0.42
G_WIN_X0, G_WIN_W, G_WIN_PITCH = -7.29, 2.70, 2.88
W1_CENTERS = [-6.15, -3.70, -1.25, 1.20, 3.65, 6.10]
UP_CENTERS = [-6.0, -3.0, 0.0, 3.0, 6.0]
SIGN_CX, SIGN_CZ = 0.62, 5.735


def mansion_mats():
    M = {}
    # signs / artwork (emissive texture on Base + Emission)
    M["fascia"] = tex_mat("MN_Fascia", texture="mansion_kisna_fascia.jpg", roughness=0.55,
                          emission_tex="mansion_kisna_fascia.jpg", emission_strength=0.96)
    M["ipec"] = tex_mat("MN_IpecBoard", texture="mansion_ipec_board.jpg", roughness=0.86,
                        emission_tex="mansion_ipec_board.jpg", emission_strength=0.27)
    M["gym_sign"] = tex_mat("MN_GymSign", texture="mansion_gym_sign.jpg", roughness=0.4, coat=0.1,
                            emission_tex="mansion_gym_sign.jpg", emission_strength=1.30)
    M["hoarding"] = tex_mat("MN_LeftPoster", texture="mansion_left_poster.jpg", roughness=0.82,
                            emission_tex="mansion_left_poster.jpg", emission_strength=0.32)
    for k, es in (("a", 0.62), ("b", 0.58), ("c", 0.64), ("d", 0.58)):
        M["bay_" + k] = tex_mat("MN_Bay_" + k.upper(), texture=f"mansion_shop_bay_{k}.jpg", roughness=0.55,
                                emission_tex=f"mansion_shop_bay_{k}.jpg", emission_strength=es)
    M["bay_glare"] = tex_mat("MN_BayGlare", texture="mansion_bay_glare.png", roughness=0.05, alpha_from_tex=True)
    M["counter_white"] = mat("MN_CounterWhite", "#d8d0bc", roughness=0.4, emission="#ffe2b8", emission_strength=0.42)
    M["bust_white"] = mat("MN_BustWhite", "#d9d2c4", roughness=0.5, emission="#ffe6c2", emission_strength=0.22)
    M["vitrine_light"] = mat("MN_VitrineLight", "#ffe9c4", roughness=0.4, emission="#ffd9a2", emission_strength=1.6)
    M["lobby"] = tex_mat("MN_LobbyArt", texture="mansion_lobby.jpg", roughness=0.55,
                         emission_tex="mansion_lobby.jpg", emission_strength=0.82)
    M["pillar_poster"] = tex_mat("MN_PillarPoster", texture="mansion_pillar_poster.jpg", roughness=0.5,
                                 emission_tex="mansion_pillar_poster.jpg", emission_strength=0.36)
    for i, es in ((1, 0.28), (2, 0.36), (3, 0.22), (4, 0.34), (5, 0.28), (6, 0.30)):
        M[f"shop_sign_{i}"] = tex_mat(f"MN_ShopSign{i}", texture=f"mansion_shop_sign_{i}.jpg", roughness=0.7,
                                      emission_tex=f"mansion_shop_sign_{i}.jpg", emission_strength=es)

    # walls / cladding
    # night walls carry a small self-lit ambient term so upper storeys always read against the black sky
    M["wall_night"] = tex_mat("MN_WallNight", texture="mansion_stucco_night.jpg", roughness=0.9,
                              emission_tex="mansion_stucco_night.jpg", emission_strength=0.34)
    M["wall_cream"] = tex_mat("MN_WallCream", texture="mansion_stucco_cream.jpg", roughness=0.84,
                              emission_tex="mansion_stucco_cream.jpg", emission_strength=0.26)
    M["chajja"] = tex_mat("MN_ChajjaCream", texture="mansion_stucco_cream_dim.jpg", roughness=0.86,
                          emission_tex="mansion_stucco_cream_dim.jpg", emission_strength=0.22)
    M["wall_w1"] = tex_mat("MN_WallW1", texture="mansion_stucco_grime.jpg", roughness=0.87,
                           emission_tex="mansion_stucco_grime.jpg", emission_strength=0.20)
    M["wall_slate"] = tex_mat("MN_WallSlate", texture="mansion_stucco_slate.jpg", roughness=0.9,
                              emission_tex="mansion_stucco_slate.jpg", emission_strength=0.30)
    M["wall_grime"] = tex_mat("MN_WallGrime", texture="mansion_stucco_grime.jpg", roughness=0.92,
                              emission_tex="mansion_stucco_grime.jpg", emission_strength=0.24)
    M["wall_plaster"] = tex_mat("MN_WallPlaster", texture="mansion_plaster_neutral.jpg", roughness=0.9,
                                normal="ph_plaster_grey_04_nor_gl_nor_gl.jpg", normal_strength=0.6)
    M["navy"] = mat("MN_NavyClad", "#0c1a3c", metallic=0.25, roughness=0.36, coat=0.35)
    M["navy_dark"] = mat("MN_NavyDark", "#071123", metallic=0.2, roughness=0.48)
    M["charcoal"] = mat("MN_CharcoalBand", "#0c0e15", metallic=0.35, roughness=0.4, coat=0.3)
    M["black"] = mat("MN_BlackMatte", "#050608", roughness=0.7)
    M["alu"] = mat("MN_AluFrame", "#8e939c", metallic=0.65, roughness=0.34)
    M["alu_dark"] = mat("MN_AluDark", "#3b404b", metallic=0.55, roughness=0.44)
    M["white_frame"] = mat("MN_WhiteFrame", "#dcd8ce", roughness=0.55, emission="#b9b4a8", emission_strength=0.16)
    M["gym_pier"] = mat("MN_GymPier", "#5d5a56", metallic=0.25, roughness=0.5)
    M["granite"] = mat("MN_Granite", "#21242a", roughness=0.34, coat=0.2, metallic=0.1)
    M["soffit"] = mat("MN_Soffit", "#080c18", roughness=0.6)
    M["ipec_bg"] = mat("MN_IpecBacking", "#1c0c10", roughness=0.5)
    M["curtain"] = mat("MN_Curtain", "#22283a", roughness=0.92)
    M["ac"] = mat("MN_ACBody", "#7f8388", roughness=0.5, metallic=0.15)
    M["tank"] = mat("MN_TankBlack", "#101318", roughness=0.62, metallic=0.1)
    M["shutter"] = tex_mat("MN_ShutterNavy", texture="mansion_shutter_navy.jpg", roughness=0.55, metallic=0.2,
                           normal="ph_painted_metal_shutter_nor_gl_nor_gl.jpg", normal_strength=0.55)

    # glass
    M["glass_shop"] = mat("MN_GlassShop", "#8fb0cc", roughness=0.06, metallic=0.35, alpha=0.08, coat=0.5)
    M["glass_gym"] = mat("MN_GlassGym", "#7fa2c4", roughness=0.08, metallic=0.22, alpha=0.05, coat=0.4)
    M["glass_dark"] = mat("MN_GlassDark", "#070b12", roughness=0.07, metallic=0.6, coat=0.5)
    M["glass_upper"] = mat("MN_GlassUpper", "#0c1626", roughness=0.08, metallic=0.6, coat=0.6,
                           emission="#0c1a30", emission_strength=0.60)
    M["upper_lit"] = mat("MN_UpperLit", "#ffc98a", roughness=0.5, emission="#ffc27a", emission_strength=1.20)
    M["upper_lit_dim"] = mat("MN_UpperLitDim", "#5a6b8c", roughness=0.5, emission="#51648a", emission_strength=0.45)
    # showroom interior shell
    M["bay_side"] = mat("MN_BaySide", "#b18e5c", roughness=0.7, emission="#7a5c34", emission_strength=0.35)
    M["bay_floor"] = mat("MN_BayFloor", "#c9b48e", roughness=0.3, coat=0.3, emission="#8a7450", emission_strength=0.30)
    M["bay_ceiling"] = mat("MN_BayCeiling", "#d9c8a6", roughness=0.7, emission="#b9a582", emission_strength=0.55)

    # emissive practicals
    M["led_cool"] = mat("MN_LED_Cool", "#dbe8ff", roughness=0.4, emission="#cfe2ff", emission_strength=3.0)
    M["led_warm"] = mat("MN_LED_Warm", "#ffe7c4", roughness=0.4, emission="#ffd9a6", emission_strength=3.0)
    M["led_blue"] = mat("MN_LED_Blue", "#86aaff", roughness=0.4, emission="#6f9bff", emission_strength=2.2)
    M["neon_blue"] = mat("MN_NeonBlue", "#4aa8ff", roughness=0.35, emission="#1b7bff", emission_strength=3.8)
    M["neon_blue2"] = mat("MN_NeonBlue2", "#78d8ff", roughness=0.35, emission="#2cb3ff", emission_strength=3.6)
    M["neon_yellow"] = mat("MN_NeonYellow", "#ffd36a", roughness=0.35, emission="#ffb23a", emission_strength=2.2)
    M["bulb"] = mat("MN_Bulb", "#ffcf8e", roughness=0.35, emission="#ffb254", emission_strength=5.0)
    M["television"] = mat("MN_TVGlow", "#1c3a66", roughness=0.4, emission="#1f4d8c", emission_strength=0.65)

    # gym interior
    M["gym_wall"] = mat("MN_GymInteriorWall", "#c9a878", roughness=0.85, emission="#c69a62", emission_strength=0.80)
    M["gym_wall_dark"] = mat("MN_GymInteriorDark", "#232b36", roughness=0.85)
    M["gym_floor"] = mat("MN_GymInteriorFloor", "#6a604e", roughness=0.5, emission="#4a4030", emission_strength=0.35)
    M["gym_ceiling"] = mat("MN_GymInteriorCeiling", "#8f8068", roughness=0.85, emission="#7d6e56", emission_strength=0.35)
    M["fan_white"] = mat("MN_FanWhite", "#eef1f5", roughness=0.4, emission="#e9eef8", emission_strength=2.4)
    M["trim_warm"] = mat("MN_TrimWarm", "#c9883e", roughness=0.4, emission="#ffb45c", emission_strength=1.0)
    return M


# ── tiny helpers ─────────────────────────────────────────────────────────────
def _bulb(p, name, x, y, z, M, r=0.022):
    p.append(sphere(name, r, (x, y, z), M["bulb"], segments=6, rings=4))


def _fairy_row(p, M, x0, x1, y, z, step=0.12, sag=0.085, r=0.021):
    n = int(round((x1 - x0) / step))
    for i in range(n + 1):
        x = x0 + i * step
        zz = z - abs(math.sin(i * 0.62)) * sag
        _bulb(p, f"mn_fairy_row_{len(p)}", x, y, zz, M, r)


def _fairy_drop(p, M, x, y, z_top, length, r=0.02, step=0.075):
    n = max(1, int(round(length / step)))
    for i in range(n + 1):
        _bulb(p, f"mn_fairy_drop_{len(p)}", x + 0.012 * math.sin(i * 1.7), y, z_top - i * step, M, r)


def _chevron(p, M, name, x, y, z, s=1.0, material_key="neon_blue"):
    """Sharp right-pointing '>' arrow (two bars meeting at the right tip)."""
    nm = M[material_key]
    ang = R(27)
    L = 0.50 * s
    tip_x = x + 0.20 * s
    for sgn in (1, -1):
        cx = tip_x - math.cos(ang) * L / 2
        cz = z - sgn * math.sin(ang) * L / 2
        p.append(box(f"{name}_bar{sgn}", (L, 0.05, 0.060 * s + 0.008), (cx, y, cz), nm, rot=(0, R(-sgn * 27), 0), bevel=0.014))


def _star(p, M, name, x, y, z, s=1.0, material_key="neon_blue2"):
    """Six-ray neon starburst (three crossed bars)."""
    nm = M[material_key]
    L = 0.56 * s
    for k in range(3):
        p.append(box(f"{name}_r{k}", (L, 0.045, 0.052 * s + 0.006), (x, y, z), nm, rot=(0, R(k * 60), 0), bevel=0.012))
    p.append(sphere(f"{name}_hub", 0.055 * s, (x, y - 0.02, z), M["led_cool"], segments=10, rings=6))


# ── facade builder ───────────────────────────────────────────────────────────
def build_facade(M):
    p = []
    rng = random.Random(404)

    # main structural core (sides visible in 3/4 views)
    p.append(box("mn_core", (BW - 0.2, BD - 0.5, Z_CORE_TOP), (0, 0.35 + (BD - 0.5) / 2, Z_CORE_TOP / 2),
                 M["wall_night"], uv_tile=3.2))

    # ══ 1. window row above IPEC: white wall + 6 white-framed dark windows (z 9.66..11.55)
    zc1 = (Z_WALL1 + Z_WIN1) / 2
    p.append(box("mn_w1_wall", (BW + 0.25, 0.5, Z_WIN1 - Z_WALL1), (0, -0.18, zc1), M["wall_cream"], uv_tile=1.5, bevel=0.012))
    # white horizontal pilaster strips that separate the windows (subtle relief)
    for i, cx in enumerate(W1_CENTERS):
        w, h = 1.78, 1.62
        zc = 10.63
        p.append(box(f"mn_w1_frame_{i}", (w + 0.18, 0.10, h + 0.18), (cx, -0.47, zc), M["white_frame"], bevel=0.018))
        p.append(box(f"mn_w1_glass_{i}", (w, 0.04, h), (cx, -0.535, zc), M["glass_dark"]))
        p.append(box(f"mn_w1_mull_{i}", (0.06, 0.05, h), (cx, -0.56, zc), M["white_frame"]))
        p.append(box(f"mn_w1_transom_{i}", (w, 0.05, 0.055), (cx, -0.56, zc + h * 0.27), M["white_frame"]))
        p.append(box(f"mn_w1_sill_{i}", (w + 0.30, 0.26, 0.085), (cx, -0.54, zc - h / 2 - 0.135), M["white_frame"], bevel=0.015))
        # curtains behind the glass (varied, mostly drawn at night)
        for sgn in (-1, 1):
            if (i + (1 if sgn > 0 else 0)) % 4 == 3:
                continue
            cw = rng.uniform(0.36, 0.58)
            cxp = cx + sgn * (w / 2 - cw / 2 - 0.02)
            p.append(box(f"mn_w1_curtain_{i}_{sgn}", (cw, 0.02, h - 0.04), (cxp, -0.505, zc), M["curtain"]))
    # subtle horizontal cornice line between window row and chajja handled by chajja

    # ══ 2. thick cream chajja (z 11.55..12.65)
    p.append(box("mn_chajja_soffit", (BW + 0.1, 0.60, 0.10), (0, -0.23, 11.60), M["soffit"]))
    p.append(box("mn_chajja_lower", (BW + 0.55, 0.98, 0.62), (0, -0.44, 12.00), M["wall_cream"], uv_tile=1.4, bevel=0.025))
    p.append(box("mn_chajja_upper", (BW + 0.70, 1.10, 0.44), (0, -0.50, 12.43), M["wall_cream"], uv_tile=1.4, bevel=0.03))
    p.append(box("mn_chajja_cap", (BW + 0.74, 1.16, 0.07), (0, -0.51, 12.685), M["wall_slate"], bevel=0.02))
    # rain streak shadow gap line
    p.append(box("mn_chajja_gap", (BW + 0.45, 0.03, 0.035), (0, -0.925, 11.70), M["soffit"]))

    # ══ 3. dark upper storey (z 12.65..15.85) + dark windows + AC + parapet
    zu = (Z_CHAJ_TOP + Z_CORE_TOP) / 2
    p.append(box("mn_upper_wall", (BW + 0.2, 0.56, Z_CORE_TOP - Z_CHAJ_TOP), (0, -0.20, zu), M["wall_night"], uv_tile=2.6))
    for i, cx in enumerate(UP_CENTERS):
        w, h, zc = 1.92, 1.50, 14.38
        p.append(box(f"mn_up_frame_{i}", (w + 0.16, 0.10, h + 0.16), (cx, -0.51, zc), M["alu_dark"], bevel=0.018))
        # most upper windows stay dark at night; one warm lit (far right) + one faint cool glimmer
        gm = M["upper_lit"] if i == 4 else (M["upper_lit_dim"] if i == 1 else M["glass_upper"])
        p.append(box(f"mn_up_glass_{i}", (w, 0.03, h), (cx, -0.57, zc), gm))
        p.append(box(f"mn_up_mull_{i}", (0.05, 0.04, h), (cx, -0.592, zc), M["alu_dark"]))
        if i == 4:
            # curtain folds + half-drawn blind silhouetted against the lit room
            for sgn in (-1, 1):
                p.append(box(f"mn_up_curt_{i}_{sgn}", (0.36, 0.02, h - 0.06), (cx + sgn * (w / 2 - 0.20), -0.592, zc), M["curtain"]))
            p.append(box(f"mn_up_blind_{i}", (w - 0.08, 0.02, 0.28), (cx, -0.592, zc + h / 2 - 0.16), M["curtain"]))
            p.append(box(f"mn_up_curt_gap_{i}", (0.035, 0.022, h - 0.04), (cx, -0.594, zc), M["alu_dark"]))
        elif i == 1:
            p.append(box(f"mn_up_curt_{i}", (w - 0.10, 0.02, 0.34), (cx, -0.592, zc + 0.36), M["curtain"]))
        p.append(box(f"mn_up_sill_{i}", (w + 0.26, 0.22, 0.075), (cx, -0.56, zc - h / 2 - 0.12), M["wall_slate"], bevel=0.012))
    # window AC unit on upper storey
    p.append(box("mn_ac_body", (0.84, 0.32, 0.56), (-4.42, -0.72, 13.42), M["ac"], bevel=0.035))
    p.append(cyl("mn_ac_grille", 0.205, 0.02, (-4.52, -0.885, 13.42), M["black"], rot=(R(90), 0, 0), vertices=18))
    for k in range(4):
        p.append(box(f"mn_ac_slat_{k}", (0.34, 0.02, 0.018), (-4.44, -0.895, 13.28 + k * 0.09), M["ac"]))
    p.append(box("mn_ac_bracket", (0.9, 0.4, 0.045), (-4.42, -0.66, 13.11), M["alu_dark"]))
    # parapet + coping
    p.append(box("mn_parapet_front", (BW + 0.35, 0.44, 0.84), (0, -0.20, 16.29), M["wall_night"], uv_tile=2.4, bevel=0.02))
    p.append(box("mn_parapet_coping", (BW + 0.52, 0.58, 0.10), (0, -0.22, 16.75), M["wall_slate"], bevel=0.025))
    for sgn in (-1, 1):
        p.append(box(f"mn_parapet_side_{sgn}", (0.44, BD - 0.3, 0.84), (sgn * 7.78, 5.35, 16.29), M["wall_night"], uv_tile=2.4))
    p.append(box("mn_parapet_back", (BW + 0.3, 0.44, 0.70), (0, 10.82, 16.22), M["wall_night"]))
    p.append(box("mn_roof", (BW - 0.15, BD - 0.55, 0.16), (0, 5.40, 15.90), M["wall_slate"]))

    # ══ 4. maroon IPEC board band (z 8.32..9.44)
    p.append(box("mn_ipec_backing", (BW + 0.15, 0.46, 1.14), (0, -0.20, 8.88), M["ipec_bg"], bevel=0.015))
    p.append(front_panel("mn_ipec_face", -7.6, 7.6, 8.335, 9.425, -0.438, M["ipec"]))
    for zz in (9.435, 8.325):
        p.append(box(f"mn_ipec_trim_{zz}", (BW + 0.2, 0.07, 0.045), (0, -0.445, zz), M["alu_dark"], bevel=0.008))

    # ══ 5. lit gym window row (z 6.42..8.32)
    p.append(box("mn_gym_backblock", (BW + 0.1, 0.42, 1.9), (0, 1.10, 7.37), M["soffit"]))
    for zz in (6.47, 8.27):
        p.append(box(f"mn_gym_beam_{zz}", (BW + 0.15, 0.48, 0.10), (0, -0.20, zz), M["alu_dark"], bevel=0.012))
    # vertical piers (warm grey aluminium) including edges
    piers = [(-7.56, 0.48)] + [(-4.50 + i * 2.88, 0.18) for i in range(4)] + [(7.36, 0.86)]
    for k, (px, pw) in enumerate(piers):
        p.append(box(f"mn_gym_pier_{k}", (pw, 0.42, 1.92), (px, -0.17, 7.37), M["gym_pier"], bevel=0.015))
    plans = [
        {"chev": [(0.25, 1.05, "neon_blue")]},
        {"chev": [(0.72, 1.0, "neon_blue")], "star": [(-0.52, 1.0, "neon_blue2")]},
        {"chev": [(-0.18, 1.05, "neon_blue2")]},
        {"chev": [(-0.62, 0.95, "neon_blue"), (0.78, 1.0, "neon_blue")], "star": [(0.06, 0.96, "neon_blue2")]},
        {"chev": [(-0.10, 1.05, "neon_blue")]},
    ]
    for i in range(5):
        x0 = G_WIN_X0 + i * G_WIN_PITCH
        x1 = x0 + G_WIN_W
        cx = (x0 + x1) / 2
        w, h, zc = G_WIN_W, 1.76, 7.38
        # interior shell
        p.append(box(f"mn_gym_back_{i}", (w + 0.1, 0.06, h + 0.12), (cx, 0.80, zc), M["gym_wall"]))
        p.append(box(f"mn_gym_floor_{i}", (w + 0.08, 0.92, 0.06), (cx, 0.34, 6.545), M["gym_floor"]))
        p.append(box(f"mn_gym_ceil_{i}", (w + 0.08, 0.92, 0.06), (cx, 0.34, 8.225), M["gym_ceiling"]))
        for sgn in (-1, 1):
            p.append(box(f"mn_gym_side_{i}_{sgn}", (0.05, 0.92, h + 0.08), (cx + sgn * (w / 2 + 0.02), 0.34, zc), M["gym_wall_dark"]))
        # warm/cool ceiling downlights inside
        for sgn in (-1, 1):
            p.append(cyl(f"mn_gym_dl_{i}_{sgn}", 0.045, 0.02, (cx + sgn * 0.62, 0.16, 8.192), M["led_warm"], vertices=10))
        # glass + aluminium frames
        p.append(box(f"mn_gym_glass_{i}", (w - 0.02, 0.016, h - 0.02), (cx, -0.05, zc), M["glass_gym"]))
        for zz in (zc + h / 2 + 0.035, zc - h / 2 - 0.035):
            p.append(box(f"mn_gym_hframe_{i}_{zz}", (w + 0.08, 0.16, 0.07), (cx, -0.09, zz), M["alu"], bevel=0.012))
        for sgn in (-1, 1):
            p.append(box(f"mn_gym_vframe_{i}_{sgn}", (0.07, 0.16, h + 0.14), (cx + sgn * (w / 2 + 0.035), -0.09, zc), M["alu"], bevel=0.012))
        # white ceiling fan (large, low, bright so it reads from the street)
        fx = cx + (-0.42 if i % 2 == 0 else 0.46)
        fy = 0.34
        fz = 7.80
        p.append(cyl(f"mn_fan_rod_{i}", 0.020, 0.42, (fx, fy, fz + 0.21), M["fan_white"], vertices=8))
        p.append(cyl(f"mn_fan_hub_{i}", 0.105, 0.09, (fx, fy, fz), M["fan_white"], vertices=14))
        fan_ang = i * 0.7 + 0.3
        for k in range(3):
            ang = fan_ang + k * math.tau / 3
            bx = box(f"mn_fan_blade_{i}_{k}", (1.10, 0.17, 0.022), (0, 0, 0), M["fan_white"], bevel=0.006)
            place(bx, loc=(fx + math.cos(ang) * 0.58, fy + math.sin(ang) * 0.58, fz - 0.012), rot_z=ang)
            p.append(bx)
        # warm hanging bulbs (golden, filament size) on thin black cords
        nb = 10 if i in (1, 3) else 9
        for k in range(nb):
            bx_ = cx + rng.uniform(-1.08, 1.08)
            by_ = rng.uniform(0.16, 0.46)
            bz_ = rng.uniform(7.72, 7.98) if k % 3 else rng.uniform(7.50, 7.66)
            p.append(tube(f"mn_bulb_cord_{i}_{k}", (bx_, by_, 8.22), (bx_, by_, bz_ + 0.035), 0.006, M["alu_dark"], vertices=5))
            p.append(sphere(f"mn_bulb_{i}_{k}", 0.052, (bx_, by_, bz_), M["bulb"], segments=10, rings=6))
        # blue neon chevrons + starbursts (as in the owner's photo)
        plan = plans[i]
        for k, (dx, sc, key) in enumerate(plan.get("chev", [])):
            _chevron(p, M, f"mn_neon_chev_{i}_{k}", cx + dx, 0.30, 7.50, s=sc, material_key=key)
        for k, (dx, sc, key) in enumerate(plan.get("star", [])):
            _star(p, M, f"mn_neon_star_{i}_{k}", cx + dx, 0.32, 7.50, s=sc, material_key=key)
        # warm interior trim strips at the sides
        for sgn in (-1, 1):
            p.append(box(f"mn_gym_trim_{i}_{sgn}", (0.04, 0.03, 1.45), (cx + sgn * (w / 2 - 0.11), 0.74, 7.40), M["trim_warm"]))

    # ══ 6. charcoal band + backlit CLUB T3 GYM box sign (z 5.05..6.42)
    p.append(box("mn_band", (BW + 0.15, 0.52, Z_BAND - Z_FAS), (0, -0.21, (Z_FAS + Z_BAND) / 2), M["charcoal"], bevel=0.015))
    p.append(box("mn_band_gap_b", (BW + 0.18, 0.05, 0.035), (0, -0.475, 5.10), M["black"]))
    p.append(box("mn_band_gap_t", (BW + 0.18, 0.05, 0.035), (0, -0.475, 6.38), M["black"]))
    # sign box (protrudes, black casing + glowing face; wide like the real band, no outline strips)
    p.append(box("mn_sign_box", (7.78, 0.42, 1.20), (SIGN_CX, -0.64, SIGN_CZ), M["black"], bevel=0.045, segments=3))
    p.append(front_panel("mn_sign_face", SIGN_CX - 3.78, SIGN_CX + 3.78, SIGN_CZ - 0.50, SIGN_CZ + 0.50, -0.853, M["gym_sign"]))
    # grey service strip + small conduit + meter to the right of the sign
    p.append(box("mn_band_conduit", (0.05, 0.06, 1.15), (5.02, -0.48, 5.73), M["alu_dark"]))
    p.append(box("mn_band_meter", (0.28, 0.12, 0.36), (5.38, -0.50, 5.85), M["alu_dark"], bevel=0.02))

    # ══ 7. deep navy KISNA fascia with fairy lights (z 3.05..5.05)
    p.append(box("mn_fascia_box", (BW + 0.10, 0.48, 2.0), (0, -0.20, 4.05), M["navy_dark"], bevel=0.012))
    p.append(front_panel("mn_fascia_face", -7.6, 7.6, 3.05, 5.05, -0.452, M["fascia"]))
    p.append(box("mn_fascia_cap", (BW + 0.22, 0.58, 0.08), (0, -0.22, 5.065), M["navy"], bevel=0.02))
    p.append(box("mn_fascia_bottomtrim", (BW + 0.20, 0.58, 0.065), (0, -0.25, 3.035), M["navy_dark"], bevel=0.015))

    # ══ 8. ground floor showroom bays (z 0.15..3.05)
    p.append(box("mn_soffit", (BW + 0.05, 0.62, 0.05), (0, -0.22, 3.02), M["soffit"]))
    p.append(box("mn_plinth", (BW + 0.1, 0.56, 0.28), (0, -0.10, 0.14), M["granite"], bevel=0.018))
    for (x0, x1, tag) in BAYS:
        cx, w = (x0 + x1) / 2, x1 - x0
        # recessed showroom shell (0.57 m deep) so every bay has real parallax behind the glass
        p.append(front_panel(f"mn_bay_back_{tag}", x0 + 0.035, x1 - 0.035, 0.24, 3.0, 0.52, M["bay_" + tag]))
        for sgn in (-1, 1):
            p.append(side_panel_x(f"mn_bay_side_{tag}_{sgn}", cx + sgn * (w / 2 - 0.032), -0.02, 0.52, 0.24, 3.0,
                                  M["bay_side"], facing=(1 if sgn < 0 else -1)))
        p.append(box(f"mn_bay_floor_{tag}", (w - 0.04, 0.60, 0.05), (cx, 0.25, 0.265), M["bay_floor"]))
        p.append(box(f"mn_bay_ceil_{tag}", (w - 0.04, 0.60, 0.05), (cx, 0.25, 2.985), M["bay_ceiling"]))
        p.append(box(f"mn_bay_cove_{tag}", (w - 0.34, 0.035, 0.028), (cx, 0.44, 2.955), M["led_warm"]))
        # glass pane
        p.append(box(f"mn_bay_glass_{tag}", (w - 0.02, 0.018, 2.70), (cx, -0.05, 1.63), M["glass_shop"]))
        # glass reflection / glare overlay (keeps the window reading as glass, not a flat poster)
        p.append(front_panel(f"mn_bay_glare_{tag}", x0 + 0.05, x1 - 0.05, 0.25, 2.99, -0.072, M["bay_glare"]))
        # 3D showroom props in front of the back wall: display counter, vitrine, necklace busts on plinths
        ccx = cx + 0.58
        p.append(box(f"mn_bay_counter_{tag}", (w * 0.40, 0.24, 0.30), (ccx, 0.23, 0.47), M["counter_white"], bevel=0.02))
        p.append(box(f"mn_bay_counter_top_{tag}", (w * 0.42, 0.28, 0.045), (ccx, 0.23, 0.635), M["granite"], bevel=0.012))
        p.append(box(f"mn_bay_vitrine_{tag}", (w * 0.36, 0.20, 0.26), (ccx, 0.23, 0.80), M["glass_shop"]))
        p.append(box(f"mn_bay_vitrine_base_{tag}", (w * 0.36, 0.20, 0.035), (ccx, 0.23, 0.685), M["vitrine_light"]))
        p.append(box(f"mn_bay_vitrine_top_{tag}", (w * 0.37, 0.21, 0.035), (ccx, 0.23, 0.94), M["alu"]))
        for pk, bx0 in enumerate((cx - 1.05, cx - 0.52)):
            p.append(box(f"mn_bay_plinth_{tag}_{pk}", (0.26, 0.24, 0.46), (bx0, 0.25, 0.51), M["counter_white"], bevel=0.015))
            p.append(cyl(f"mn_bay_bust_{tag}_{pk}", 0.105, 0.25, (bx0, 0.25, 0.86), M["bust_white"], radius2=0.055, vertices=14, bevel=0.01))
            p.append(cyl(f"mn_bay_neck_{tag}_{pk}", 0.118, 0.030, (bx0, 0.25, 0.775), M["vitrine_light"], vertices=14))
        # frames (deep jambs and head close the recess sides)
        for sgn in (-1, 1):
            p.append(box(f"mn_bay_jamb_{tag}_{sgn}", (0.075, 0.62, 2.78), (cx + sgn * (w / 2 - 0.036), 0.235, 1.64), M["navy_dark"], bevel=0.01))
        p.append(box(f"mn_bay_head_{tag}", (w, 0.64, 0.09), (cx, 0.235, 3.005), M["navy_dark"], bevel=0.012))
        p.append(box(f"mn_bay_sill_{tag}", (w + 0.02, 0.30, 0.15), (cx, -0.08, 0.285), M["granite"], bevel=0.018))
        p.append(box(f"mn_bay_threshold_{tag}", (w - 0.34, 0.02, 0.028), (cx, -0.025, 0.33), M["led_warm"]))
    # navy pillars with festive poster + fairy strands
    poster_xs = []
    for k, (px, pw) in enumerate(PILLARS):
        p.append(box(f"mn_pillar_{k}", (pw, 0.44, 3.02), (px, -0.16, 1.51), M["navy"], bevel=0.015))
        if k < 4:
            pw_ = min(0.34, pw - 0.06)
            ph = pw_ * (1024 / 224)
            p.append(front_panel(f"mn_pillar_poster_{k}", px - pw_ / 2, px + pw_ / 2, 1.50 - ph / 2, 1.50 + ph / 2, -0.385, M["pillar_poster"]))
            poster_xs.append(px)
        else:
            pw_ = min(0.34, pw - 0.06)
            ph = pw_ * (1024 / 224)
            p.append(front_panel(f"mn_pillar_poster_{k}", px - pw_ / 2, px + pw_ / 2, 1.50 - ph / 2, 1.50 + ph / 2, -0.385, M["pillar_poster"]))
    # right corner pier with poster
    p.append(box("mn_rc_pier", (RC_PIER_W, 0.46, 3.05), (RC_PIER_X, -0.17, 1.525), M["navy"], bevel=0.015))

    # ══ 9. stair lobby to Club T3 GYM (x 5.38..7.38, recessed, lit)
    lx = (LOBBY_X0 + LOBBY_X1) / 2
    lw = LOBBY_X1 - LOBBY_X0
    p.append(box("mn_lobby_wall_l", (0.06, 1.30, 2.86), (LOBBY_X0 + 0.03, 0.62, 1.57), M["navy"]))
    p.append(box("mn_lobby_wall_r", (0.06, 1.30, 2.86), (LOBBY_X1 - 0.03, 0.62, 1.57), M["navy"]))
    p.append(box("mn_lobby_ceiling", (lw, 1.34, 0.07), (lx, 0.62, 3.005), M["soffit"]))
    p.append(box("mn_lobby_floor", (lw, 1.34, 0.10), (lx, 0.62, 0.16), M["granite"]))
    p.append(front_panel("mn_lobby_face", LOBBY_X0 + 0.06, LOBBY_X1 - 0.06, 0.22, 2.97, 1.20, M["lobby"]))
    p.append(box("mn_lobby_step_1", (lw - 0.06, 0.32, 0.07), (lx, -0.26, 0.185), M["granite"], bevel=0.012))
    p.append(box("mn_lobby_step_2", (lw - 0.06, 0.34, 0.07), (lx, 0.04, 0.245), M["granite"], bevel=0.012))
    # lobby lights + pendant + blue wayfinding screen
    p.append(box("mn_lobby_led", (1.15, 0.07, 0.03), (lx - 0.12, 0.30, 2.96), M["led_cool"]))
    p.append(tube("mn_lobby_cord", (6.95, 0.42, 2.97), (6.95, 0.42, 2.52), 0.007, M["alu_dark"], vertices=5))
    p.append(sphere("mn_lobby_pendant", 0.06, (6.95, 0.42, 2.46), M["bulb"], segments=10, rings=6))
    p.append(box("mn_lobby_screen_box", (0.46, 0.05, 0.62), (7.06, 0.02, 2.28), M["black"], bevel=0.012))
    p.append(front_panel("mn_lobby_screen", 6.84, 7.28, 1.98, 2.58, -0.008, mat("MN_ScreenBlue", "#0a1930", emission="#12366a", emission_strength=0.80)))
    p.append(text_mesh("mn_lobby_t3", "T3", 0.21, (7.06, -0.018, 2.38), M["led_cool"], font="SairaCondensed-Black.ttf", extrude=0.012, italic=0.28))
    p.append(text_mesh("mn_lobby_club", "CLUB", 0.075, (7.01, -0.018, 2.51), mat("MN_ScreenWhite", "#e8f0ff", emission="#dfe9ff", emission_strength=1.6), font="SairaCondensed-Black.ttf", extrude=0.006, italic=0.25))
    p.append(text_mesh("mn_lobby_gym", "GYM", 0.075, (7.12, -0.018, 2.245), M["led_cool"], font="SairaCondensed-Black.ttf", extrude=0.006, italic=0.25))
    p.append(text_mesh("mn_lobby_floor2", "2ND FLOOR", 0.048, (7.06, -0.018, 2.09), M["led_cool"], font="SairaCondensed-Bold.ttf", extrude=0.005, spacing=1.1))

    # ══ 10. fairy lights spilling over the fascia top, showroom edges and down the pillars
    _fairy_row(p, M, -7.60, 7.66, -0.585, 5.00, step=0.105, sag=0.065, r=0.018)
    for k in range(15):
        _fairy_drop(p, M, -7.1 + k * 1.015, -0.585, 5.01, 0.20 + 0.10 * ((k * 5) % 3), r=0.017, step=0.085)
    _fairy_row(p, M, -7.66, 7.72, -0.58, 3.00, step=0.115, sag=0.10)
    _fairy_row(p, M, -7.62, 7.68, -0.57, 2.93, step=0.23, sag=0.055, r=0.017)
    for px in poster_xs + [RC_PIER_X]:
        for j in range(5):
            xx = px - 0.16 + j * 0.08
            length = 0.22 + 0.12 * ((j * 3 + int(px * 7)) % 4)
            _fairy_drop(p, M, xx, -0.42, 3.0, length, r=0.018)
    # straight icicle drops across the two ends of the fascia
    for xx in (-7.56, -7.3, 7.36, 7.6):
        _fairy_drop(p, M, xx, -0.58, 3.0, 0.55, r=0.019)

    # ══ 11. rooftop utilities (visible silhouettes above parapet)
    p.append(box("mn_bulkhead", (3.3, 3.4, 2.2), (4.2, 8.0, 17.10), M["wall_night"], uv_tile=2.0))
    p.append(box("mn_bulkhead_cap", (3.55, 3.65, 0.12), (4.2, 8.0, 18.24), M["wall_slate"]))
    p.append(box("mn_bulkhead_door", (0.95, 0.06, 1.9), (2.8, 6.27, 16.98), M["alu_dark"]))
    for i, (tx, ty) in enumerate(((-4.9, 8.0), (-3.2, 8.4), (-1.5, 7.8))):
        p.append(cyl(f"mn_tank_{i}", 0.74, 1.45, (tx, ty, 16.73), M["tank"], vertices=20, bevel=0.05))
        p.append(cyl(f"mn_tank_lid_{i}", 0.78, 0.10, (tx, ty, 17.47), M["alu_dark"], vertices=20))
        p.append(cyl(f"mn_tank_base_{i}", 0.78, 0.10, (tx, ty, 16.02), M["alu_dark"], vertices=20))
    # second stair bulkhead + tank on the left, and a light parapet railing silhouette
    p.append(box("mn_bulkhead2", (2.5, 2.7, 1.55), (-4.7, 8.3, 16.78), M["wall_night"], uv_tile=2.0))
    p.append(box("mn_bulkhead2_cap", (2.72, 2.92, 0.10), (-4.7, 8.3, 17.60), M["wall_slate"]))
    p.append(cyl("mn_tank_4", 0.72, 1.35, (1.55, 8.7, 16.66), M["tank"], vertices=20, bevel=0.05))
    p.append(cyl("mn_tank_4_lid", 0.76, 0.09, (1.55, 8.7, 17.36), M["alu_dark"], vertices=20))
    p.append(tube("mn_rail_top", (-7.72, 0.02, 17.30), (7.72, 0.02, 17.30), 0.028, M["alu_dark"], vertices=8))
    p.append(tube("mn_rail_mid", (-7.72, 0.02, 17.02), (7.72, 0.02, 17.02), 0.022, M["alu_dark"], vertices=8))
    for rx in (-7.72, -3.86, 0.0, 3.86, 7.72):
        p.append(tube(f"mn_rail_post_{int(rx*100)}", (rx, 0.02, 16.78), (rx, 0.02, 17.32), 0.026, M["alu_dark"], vertices=6))
    p.append(cyl("mn_roof_mast", 0.05, 4.6, (-6.4, 7.0, 18.2), M["alu_dark"], vertices=10))
    for k, zz in enumerate((19.2, 19.7, 20.2)):
        p.append(tube(f"mn_mast_arm_{k}", (-6.4, 6.6, zz), (-6.4, 7.4, zz), 0.018, M["alu_dark"], vertices=6))
    p.append(cyl("mn_dish_pole", 0.045, 1.6, (1.2, 5.6, 16.7), M["alu_dark"], vertices=8))
    p.append(sphere("mn_dish", 0.5, (1.2, 5.45, 17.55), M["ac"], segments=14, rings=8, scale=(1, 0.32, 1)))
    p.append(box("mn_roof_solar", (2.4, 1.3, 0.09), (-5.6, 4.2, 16.42), mat("MN_SolarPanel", "#0b1224", roughness=0.2, metallic=0.6, coat=0.5), rot=(R(24), 0, 0)))

    # ══ 12. side elevation windows (both sides; right side shows in 3/4 views)
    for sgn in (-1, 1):
        for li, zc in enumerate((2.0, 4.55, 7.2, 10.2, 13.9)):
            for j, wy in enumerate((2.4, 5.4, 8.4)):
                if li == 0 and j == 0:
                    continue
                p.append(box(f"mn_sw_frame_{sgn}_{li}_{j}", (0.09, 1.66, 1.56), (sgn * 7.72, wy, zc), M["alu_dark"], bevel=0.015))
                p.append(box(f"mn_sw_glass_{sgn}_{li}_{j}", (0.05, 1.46, 1.36), (sgn * 7.765, wy, zc), M["glass_dark"]))
    # side ground shutter facing the lane (right side)
    p.append(box("mn_side_shutter", (0.06, 2.6, 2.6), (7.72, 3.6, 1.62), M["shutter"], uv_tile=1.6))
    return p
