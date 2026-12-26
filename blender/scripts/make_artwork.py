"""RETIRED (D-029) — kept as source only; not used by any build or shipped to the site.

Original in-house illustration for Club T3 GYM: 'Rising Sun Sentinel'.
A geometric screenprint-style faceless athletic warrior with a staff before a vermilion rising sun.
100% procedural original artwork — no existing anime/manga/game character, no real person, no text.
Output: blender/assets/textures/original_artwork.png (also copied to public/textures and webp in public/images).
"""
from pathlib import Path
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender" / "assets" / "textures"
OUT.mkdir(parents=True, exist_ok=True)
PUB = ROOT / "public" / "textures"; PUB.mkdir(parents=True, exist_ok=True)
IMGDIR = ROOT / "public" / "images" / "artwork"; IMGDIR.mkdir(parents=True, exist_ok=True)
random.seed(7); np.random.seed(7)

BASE_W, BASE_H = 1024, 1536
S = 2
W, H = BASE_W * S, BASE_H * S

INK = (20, 21, 25)
INK2 = (39, 43, 52)
INK3 = (62, 67, 78)
CREAM = (241, 231, 211)
PAPER = (236, 223, 198)
VERM = (224, 66, 40)
ORANGE = (242, 138, 46)
VOLT = (200, 245, 59)
VOLT_D = (150, 194, 38)
SAND = (222, 195, 146)


def P(pts):
    return [(x * S, y * S) for x, y in pts]


def poly(dr, pts, fill, outline=None, width=1):
    dr.polygon(P(pts), fill=fill)
    if outline:
        dr.line(P(pts + [pts[0]]), fill=outline, width=width * S, joint="curve")


def ell(dr, cx, cy, rx, ry, fill, outline=None, width=1):
    box = [(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S]
    dr.ellipse(box, fill=fill, outline=outline, width=width * S)


def line(dr, pts, fill, width=4, joint="curve"):
    dr.line(P(pts), fill=fill, width=max(1, int(width * S)), joint=joint)


def make():
    # ── paper base with subtle grain ────────────────────────────────────────
    base = Image.new("RGB", (W, H), PAPER)
    arr = np.asarray(base, dtype=np.float32)
    grain = (np.random.rand(H, W, 1) - 0.5) * 22
    cloud = Image.fromarray(((np.random.rand(H // 8, W // 8) - 0.5) * 255 + 128).clip(0, 255).astype(np.uint8), "L").resize((W, H), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(10))
    cloud_arr = (np.asarray(cloud, dtype=np.float32)[..., None] - 128) * 0.12
    yy, xx = np.mgrid[0:H, 0:W]
    edge = ((np.abs(xx - W / 2) / (W / 2)) ** 3 + (np.abs(yy - H / 2) / (H / 2)) ** 3) * 10
    arr = (arr + grain + cloud_arr - edge[..., None]).clip(0, 255)
    img = Image.fromarray(arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(img, "RGBA")

    # outer ink frame + cut-paper margin
    dr.rectangle([28 * S, 28 * S, W - 28 * S, H - 28 * S], outline=INK, width=5 * S)
    dr.rectangle([42 * S, 42 * S, W - 42 * S, H - 42 * S], outline=(INK[0], INK[1], INK[2], 110), width=1 * S)

    sun_cx, sun_cy, sun_r = 512, 560, 330
    # ── sun rays (layered screenprint background) ───────────────────────────
    # soft sand wide rays
    for i in range(0, 360, 15):
        a = math.radians(i - 90)
        w = math.radians(4.2)
        r0, r1 = sun_r + 26, 1350
        pts = [(sun_cx + math.cos(a - w) * r0, sun_cy + math.sin(a - w) * r0),
               (sun_cx + math.cos(a - w * 0.3) * r1, sun_cy + math.sin(a - w * 0.3) * r1),
               (sun_cx + math.cos(a + w * 0.3) * r1, sun_cy + math.sin(a + w * 0.3) * r1),
               (sun_cx + math.cos(a + w) * r0, sun_cy + math.sin(a + w) * r0)]
        dr.polygon(P(pts), fill=SAND + (150,))
    # bold ink and vermilion wedge rays, asymmetric for dynamism
    ray_specs = [(-150, 9, INK), (-120, 6, VERM), (-92, 8, INK), (-62, 5, ORANGE), (-34, 8, INK),
                 (-8, 6, VERM), (16, 7, INK), (44, 5, ORANGE), (70, 8, INK), (98, 6, VERM),
                 (128, 8, INK), (154, 5, ORANGE), (178, 8, INK), (-178, 4, VERM)]
    for deg, spread, col in ray_specs:
        a = math.radians(deg - 90); w = math.radians(spread * 0.5)
        r0, r1 = sun_r + 20, 1420
        pts = [(sun_cx + math.cos(a - w) * r0, sun_cy + math.sin(a - w) * r0),
               (sun_cx + math.cos(a) * r1, sun_cy + math.sin(a) * r1),
               (sun_cx + math.cos(a + w) * r0, sun_cy + math.sin(a + w) * r0)]
        dr.polygon(P(pts), fill=col + (232,))
    # offset second print in vermilion for a few ink rays
    for deg in (-150, -92, 16, 70, 128):
        a = math.radians(deg - 90 + 1.7); w = math.radians(4.5)
        r0, r1 = sun_r + 60, 1380
        pts = [(sun_cx + math.cos(a - w) * r0 + 5, sun_cy + math.sin(a - w) * r0 + 4),
               (sun_cx + math.cos(a) * r1 + 5, sun_cy + math.sin(a) * r1 + 4),
               (sun_cx + math.cos(a + w) * r0 + 5, sun_cy + math.sin(a + w) * r0 + 4)]
        dr.polygon(P(pts), fill=VERM + (135,))

    # halo ring
    dr.ellipse([(sun_cx - 368) * S, (sun_cy - 368) * S, (sun_cx + 368) * S, (sun_cy + 368) * S], outline=INK + (210,), width=3 * S)

    # ── rising sun disc with cut bands ─────────────────────────────────────
    sun_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sun_layer, "RGBA")
    sd.ellipse([(sun_cx - sun_r) * S, (sun_cy - sun_r) * S, (sun_cx + sun_r) * S, (sun_cy + sun_r) * S], fill=VERM + (255,))
    # inner warm sun glow top half
    sd.ellipse([(sun_cx - sun_r + 36) * S, (sun_cy - sun_r + 28) * S, (sun_cx + sun_r - 36) * S, (sun_cy + sun_r - 22) * S], fill=ORANGE + (255,))
    sd.ellipse([(sun_cx - sun_r + 105) * S, (sun_cy - sun_r + 92) * S, (sun_cx + sun_r - 115) * S, (sun_cy + sun_r - 120) * S], fill=(246, 160, 62, 255))
    # lower half darker bands (stylised sunrise clouds cut through sun)
    mask = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(mask)
    bands = [(668, 34, -30), (718, 20, 20), (752, 48, -10), (806, 26, 30), (842, 56, 0)]
    for by, bh, skew in bands:
        pts = [(sun_cx - 400 + skew, by), (sun_cx + 400 + skew, by + 6), (sun_cx + 400 + skew, by + bh), (sun_cx - 400 + skew, by + bh - 4)]
        md.polygon(P(pts), fill=255)
    # wave-ish secondary thin bands
    md.polygon(P([(sun_cx - 400, 688), (sun_cx + 400, 690), (sun_cx + 400, 700), (sun_cx - 400, 698)]), fill=255)
    md.polygon(P([(sun_cx - 400, 778), (sun_cx + 400, 770), (sun_cx + 400, 782), (sun_cx - 400, 790)]), fill=255)
    # clip cut bands to sun circle
    circ = Image.new("L", (W, H), 0)
    ImageDraw.Draw(circ).ellipse([(sun_cx - sun_r) * S, (sun_cy - sun_r) * S, (sun_cx + sun_r) * S, (sun_cy + sun_r) * S], fill=255)
    from PIL import ImageChops
    cutmask = ImageChops.multiply(mask, circ)
    cream_layer = Image.new("RGBA", (W, H), PAPER + (255,))
    sun_layer = Image.composite(cream_layer, sun_layer, cutmask)
    # add ink offset bands inside cut bands
    ink_layer = Image.new("RGBA", (W, H), INK + (255,))
    band2 = Image.new("L", (W, H), 0); bd = ImageDraw.Draw(band2)
    for by, bh, skew in [(684, 8, 18), (742, 7, -8), (828, 10, 12)]:
        bd.polygon(P([(sun_cx - 400 + skew, by), (sun_cx + 400 + skew, by + 4), (sun_cx + 400 + skew, by + bh), (sun_cx - 400 + skew, by + bh - 3)]), fill=255)
    band2 = ImageChops.multiply(band2, circ)
    sun_layer = Image.composite(ink_layer, sun_layer, band2)
    # halftone dots along lower-left of sun
    dots = Image.new("RGBA", (W, H), (0, 0, 0, 0)); dd = ImageDraw.Draw(dots, "RGBA")
    for gy in range(int(sun_cy - 20), sun_cy + sun_r - 8, 14):
        for gx in range(int(sun_cx - sun_r + 12), sun_cx + sun_r, 14):
            if (gx - sun_cx) ** 2 + (gy - sun_cy) ** 2 < (sun_r - 12) ** 2 and gy > sun_cy + 30:
                t = (gy - (sun_cy + 30)) / sun_r
                r = max(0.6, 3.6 * t)
                if ((gx // 14) + (gy // 14)) % 2 == 0:
                    dd.ellipse([(gx - r) * S, (gy - r) * S, (gx + r) * S, (gy + r) * S], fill=INK + (int(90 + 110 * t),))
    sun_layer = Image.alpha_composite(sun_layer, dots)
    img.paste(sun_layer, (0, 0), sun_layer)

    # ink ring around sun
    dr = ImageDraw.Draw(img, "RGBA")
    dr.ellipse([(sun_cx - sun_r) * S, (sun_cy - sun_r) * S, (sun_cx + sun_r) * S, (sun_cy + sun_r) * S], outline=INK, width=5 * S)

    # ── background geometric mountain bands / ground ────────────────────────
    poly(dr, [(60, 1050), (210, 900), (330, 1020), (430, 955), (560, 1060), (700, 910), (860, 1040), (968, 960), (968, 1420), (60, 1420)], SAND + (215,))
    poly(dr, [(60, 1120), (230, 1010), (350, 1100), (500, 1030), (660, 1120), (820, 1010), (968, 1080), (968, 1430), (60, 1430)], (207, 170, 120, 225))
    # distant birds / small sun mark
    for bx, by, bs in [(150, 390, 15), (196, 356, 10), (846, 450, 13), (810, 420, 9)]:
        line(dr, [(bx - bs, by), (bx, by - bs * 0.5), (bx + bs, by)], INK, 3)
    # corner sun monogram (top-left & bottom-right stamp)
    for cx, cy, r in [(122, 132, 32), (902, 1404, 32)]:
        ell(dr, cx, cy, r, r, VERM, INK, 3)
        for a in range(0, 360, 45):
            aa = math.radians(a)
            line(dr, [(cx + math.cos(aa) * (r + 8), cy + math.sin(aa) * (r + 8)), (cx + math.cos(aa) * (r + 22), cy + math.sin(aa) * (r + 22))], INK, 4)

    # ground base slash under feet
    poly(dr, [(128, 1352), (360, 1312), (700, 1318), (896, 1296), (928, 1322), (700, 1372), (360, 1368), (150, 1388)], INK)
    poly(dr, [(190, 1392), (470, 1364), (820, 1376), (860, 1398), (560, 1416), (250, 1412)], VERM)
    # ink brush splatters
    for _ in range(44):
        x = random.choice([random.randint(80, 320), random.randint(700, 950)])
        y = random.randint(1120, 1420)
        r = random.uniform(1.5, 7)
        col = random.choice([INK, INK, VERM, ORANGE])
        dr.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=col + (random.randint(150, 235),))

    # ── warrior layer (drawn separately for misregistration) ───────────────
    war = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    wd = ImageDraw.Draw(war, "RGBA")

    # cape (behind body, sweeping left with wind)
    cape_outer = [(430, 682), (350, 690), (215, 822), (118, 1000), (92, 1140), (168, 1090), (244, 1120), (300, 1040), (350, 980), (398, 860)]
    poly(wd, cape_outer, INK)
    # cape highlight folds
    poly(wd, [(382, 726), (276, 838), (170, 1016), (138, 1082), (196, 1044), (272, 950), (352, 820)], INK2)
    poly(wd, [(332, 742), (236, 850), (156, 1018), (222, 938), (306, 806)], VERM)
    line(wd, [(404, 706), (300, 838), (206, 1014)], INK3, 4)
    line(wd, [(355, 730), (262, 856), (182, 1010)], INK3, 3)
    # volt cape trim
    line(wd, [(350, 690), (215, 822), (118, 1000), (92, 1140)], VOLT, 7)

    # staff diagonal (behind right hand, in front of cape; drawn before torso)
    staff_a, staff_b = (160, 1278), (840, 388)
    line(wd, [staff_a, staff_b], INK, 16)
    line(wd, [(staff_a[0] + 4, staff_a[1] + 1), (staff_b[0] + 4, staff_b[1] + 1)], INK3, 3)
    # grip wraps
    for t in [0.35, 0.39, 0.62, 0.66]:
        gx = staff_a[0] + (staff_b[0] - staff_a[0]) * t; gy = staff_a[1] + (staff_b[1] - staff_a[1]) * t
        line(wd, [(gx - 10, gy - 5), (gx + 10, gy + 5)], ORANGE, 5)
    # spear tip (original leaf/diamond blade in volt and ink)
    tip_dir = (math.cos(math.atan2(staff_b[1] - staff_a[1], staff_b[0] - staff_a[0])), math.sin(math.atan2(staff_b[1] - staff_a[1], staff_b[0] - staff_a[0])))
    import numpy as _np
    ux, uy = tip_dir; px, py = -uy, ux
    tip_base = (staff_b[0] - ux * 8, staff_b[1] - uy * 8)
    blade = [(tip_base[0] + ux * 150, tip_base[1] + uy * 150),
             (tip_base[0] + px * 34, tip_base[1] + py * 34),
             (tip_base[0] - ux * 8, tip_base[1] - uy * 8),
             (tip_base[0] - px * 34, tip_base[1] - py * 34)]
    poly(wd, blade, VOLT, INK, 4)
    poly(wd, [(tip_base[0] + ux * 150, tip_base[1] + uy * 150), (tip_base[0] + px * 34, tip_base[1] + py * 34), (tip_base[0] + ux * 16, tip_base[1] + uy * 16)], INK)
    line(wd, [(tip_base[0] - ux * 4, tip_base[1] - uy * 4), (tip_base[0] + ux * 144, tip_base[1] + uy * 144)], INK, 2)
    # tassel under blade
    poly(wd, [(tip_base[0] - 2, tip_base[1] + 12), (tip_base[0] - 42, tip_base[1] + 58), (tip_base[0] - 20, tip_base[1] + 62), (tip_base[0] + 8, tip_base[1] + 18)], VERM)
    poly(wd, [(tip_base[0] + 2, tip_base[1] + 12), (tip_base[0] - 18, tip_base[1] + 82), (tip_base[0] - 2, tip_base[1] + 74), (tip_base[0] + 14, tip_base[1] + 20)], ORANGE)

    # legs (wide athletic stance, angular greaves)
    # left leg (viewer left)
    poly(wd, [(450, 972), (392, 1010), (332, 1138), (292, 1172), (240, 1312), (212, 1352), (336, 1360), (388, 1342), (352, 1308), (378, 1218), (426, 1136), (480, 1048)], INK)
    # right leg
    poly(wd, [(548, 1000), (606, 1012), (660, 1128), (712, 1168), (758, 1306), (798, 1344), (694, 1364), (640, 1344), (674, 1310), (642, 1216), (592, 1136), (542, 1068)], INK)
    # thigh/shin highlight planes
    poly(wd, [(404, 1032), (364, 1128), (308, 1180), (268, 1296), (302, 1318), (340, 1204), (398, 1132), (446, 1042)], INK2)
    poly(wd, [(580, 1040), (640, 1146), (690, 1192), (728, 1300), (704, 1310), (656, 1202), (600, 1148), (560, 1062)], INK2)
    # knee guards volt accent
    poly(wd, [(318, 1212), (356, 1188), (378, 1214), (346, 1252), (312, 1240)], VOLT, INK, 2)
    poly(wd, [(646, 1206), (686, 1198), (706, 1236), (676, 1262), (646, 1238)], VOLT, INK, 2)
    line(wd, [(326, 1222), (356, 1206), (370, 1222)], INK, 3)
    line(wd, [(656, 1220), (684, 1214), (694, 1234)], INK, 3)
    # shin bands
    for dy in (0, 34):
        line(wd, [(272 + dy * 0.2, 1296 + dy), (316, 1310 + dy)], INK3, 4)
        line(wd, [(690, 1298 + dy), (740 - dy * 0.15, 1308 + dy)], INK3, 4)
    # boots
    poly(wd, [(190, 1352), (330, 1362), (388, 1342), (376, 1372), (324, 1392), (186, 1384)], INK, CREAM, 2)
    poly(wd, [(690, 1362), (814, 1344), (842, 1372), (790, 1392), (686, 1390)], INK, CREAM, 2)
    line(wd, [(206, 1368), (356, 1374)], VOLT, 4)
    line(wd, [(704, 1378), (824, 1360)], VOLT, 4)

    # belt / waist
    poly(wd, [(426, 956), (592, 968), (606, 1012), (438, 1000)], INK)
    poly(wd, [(470, 970), (548, 978), (552, 1002), (474, 994)], ORANGE, INK, 2)
    poly(wd, [(496, 972), (524, 974), (524, 998), (496, 996)], CREAM, INK, 2)
    line(wd, [(438, 1000), (510, 1012), (606, 1012)], VOLT, 4)

    # torso: V-tapered athletic armor
    torso = [(392, 706), (440, 660), (512, 678), (586, 660), (636, 706), (612, 842), (590, 962), (512, 998), (434, 962), (412, 842)]
    poly(wd, torso, INK)
    # pectoral / armor planes
    poly(wd, [(404, 720), (508, 694), (510, 812), (444, 846), (416, 790)], INK2)
    poly(wd, [(516, 694), (624, 722), (606, 792), (576, 846), (514, 812)], INK2)
    poly(wd, [(514, 694), (576, 708), (552, 766), (514, 750)], INK3)
    # central crest/lines
    line(wd, [(512, 680), (512, 980)], (12, 13, 16), 4)
    line(wd, [(444, 846), (512, 862), (576, 846)], (12, 13, 16), 5)
    # ab segments
    for i, y in enumerate((878, 914, 950)):
        wdt = 48 - i * 8
        line(wd, [(512 - wdt, y), (512, y + 8), (512 + wdt, y)], INK3, 3)
    # volt diagonal sash from left shoulder across chest to right waist
    poly(wd, [(400, 708), (432, 694), (598, 930), (586, 954), (550, 962), (536, 936)], VOLT, INK, 2)
    poly(wd, [(400, 708), (416, 700), (540, 874), (526, 880)], VOLT_D)
    line(wd, [(436, 690), (594, 924)], INK, 3)
    # circular sun emblem on chest (right chest)
    ell(wd, 562, 756, 24, 24, ORANGE, INK, 3)
    ell(wd, 562, 756, 11, 11, CREAM, INK, 2)
    line(wd, [(562, 720), (562, 736)], INK, 3); line(wd, [(562, 776), (562, 792)], INK, 3)
    line(wd, [(526, 756), (542, 756)], INK, 3); line(wd, [(582, 756), (598, 756)], INK, 3)
    # shoulder pauldrons (big geometric plates)
    poly(wd, [(380, 682), (448, 654), (454, 702), (424, 752), (372, 728)], INK, CREAM, 2)
    poly(wd, [(648, 682), (580, 654), (574, 702), (604, 752), (656, 728)], INK, CREAM, 2)
    poly(wd, [(390, 690), (438, 668), (440, 694), (406, 722)], INK2)
    poly(wd, [(638, 690), (590, 668), (588, 694), (622, 722)], INK2)
    line(wd, [(382, 700), (414, 744)], VOLT, 4)
    line(wd, [(646, 700), (614, 744)], VOLT, 4)

    # neck
    poly(wd, [(480, 640), (552, 640), (564, 692), (512, 708), (466, 692)], INK)
    line(wd, [(492, 654), (512, 690), (540, 654)], INK3, 3)

    # head (faceless masked sentinel, original geometric design)
    # crest / hair sweep to right (dynamic)
    poly(wd, [(500, 508), (540, 478), (606, 488), (644, 518), (654, 548), (614, 530), (572, 540), (552, 568), (530, 546)], INK)
    poly(wd, [(538, 492), (594, 494), (624, 512), (580, 506), (550, 520)], INK3)
    # head silhouette
    ell(wd, 514, 578, 61, 75, INK)
    # jaw/cheek planes
    poly(wd, [(458, 586), (480, 636), (512, 654), (548, 634), (566, 586), (548, 612), (512, 626), (478, 610)], INK2)
    # eyes: narrow volt visor slit (faceless / no human identity)
    poly(wd, [(468, 566), (512, 558), (558, 566), (552, 582), (512, 576), (474, 582)], VOLT, INK, 2)
    poly(wd, [(486, 568), (540, 568), (534, 576), (488, 576)], CREAM)
    # mask lower face plate
    poly(wd, [(482, 604), (512, 596), (546, 604), (534, 636), (512, 650), (492, 634)], INK3, INK, 2)
    line(wd, [(498, 620), (512, 628), (526, 620)], CREAM, 2)
    # headband volt with trailing ribbons
    poly(wd, [(452, 540), (512, 528), (576, 538), (578, 558), (512, 548), (452, 560)], VOLT, INK, 2)
    poly(wd, [(574, 540), (640, 556), (684, 598), (650, 590), (612, 568), (578, 560)], VOLT, INK, 2)
    poly(wd, [(576, 552), (642, 592), (666, 640), (630, 614), (592, 580), (576, 568)], ORANGE, INK, 2)
    ell(wd, 512, 542, 15, 15, ORANGE, INK, 3)
    ell(wd, 512, 542, 5, 5, CREAM)

    # arms (both gripping the diagonal staff)
    # viewer-left arm: shoulder (392,720) -> elbow (286,824) -> hand (348,962) on staff
    poly(wd, [(386, 704), (432, 738), (352, 826), (384, 894), (356, 976), (312, 960), (292, 884), (260, 830), (300, 768)], INK)
    # bicep highlight
    poly(wd, [(376, 720), (318, 776), (298, 822), (332, 810), (390, 746)], INK2)
    # forearm guard (volt/ink)
    poly(wd, [(282, 846), (332, 826), (372, 922), (346, 964), (310, 942), (290, 896)], INK2, CREAM, 2)
    line(wd, [(300, 856), (344, 922)], VOLT, 4)
    line(wd, [(312, 842), (356, 910)], INK3, 3)
    # hand grip (fist around staff at 346, 938)
    ell(wd, 348, 934, 26, 24, INK, CREAM, 2)
    for k in range(4):
        line(wd, [(332, 920 + k * 8), (364, 914 + k * 8)], INK3, 3)
    # viewer-right arm: shoulder (634,720) -> elbow (746,674) -> hand (746,548) on staff
    poly(wd, [(634, 706), (666, 732), (780, 696), (806, 616), (790, 546), (744, 548), (750, 646), (678, 674), (634, 690)], INK)
    # upper arm plane
    poly(wd, [(644, 696), (748, 668), (792, 584), (774, 670), (668, 706)], INK2)
    poly(wd, [(738, 560), (790, 552), (810, 622), (786, 666), (750, 648)], INK2, CREAM, 2)
    line(wd, [(756, 566), (794, 610)], VOLT, 4)
    # hand grip around staff at 752, 560
    ell(wd, 756, 566, 26, 24, INK, CREAM, 2)
    for k in range(4):
        line(wd, [(742, 552 + k * 8), (774, 548 + k * 8)], INK3, 3)
    # forearm wraping (orange band on left bicep)
    poly(wd, [(274, 804), (304, 760), (328, 776), (300, 822)], ORANGE, INK, 2)

    # ink outline / rim-light cream on select edges (body readability)
    line(wd, [(392, 706), (372, 728)], CREAM, 2)
    line(wd, [(636, 706), (656, 728)], CREAM, 2)
    line(wd, [(240, 1312), (212, 1352)], CREAM, 2)
    line(wd, [(758, 1306), (798, 1344)], CREAM, 2)

    # misregistration vermilion silhouette behind (offset -7,+5, alpha)
    off = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    off.paste(war, (-7 * S, 5 * S), war)
    tint = Image.new("RGBA", (W, H), VERM + (255,))
    off_tinted = Image.composite(tint, Image.new("RGBA", (W, H), (0, 0, 0, 0)), off.split()[3]).copy()
    # use alpha of off but color tinted, semi transparent
    alpha = off.split()[3].point(lambda v: int(v * 0.55))
    off_tinted.putalpha(alpha)
    img.paste(off_tinted, (0, 0), off_tinted)
    img.paste(war, (0, 0), war)

    # ── final overlays: grain, brush edges, seal ────────────────────────────
    dr = ImageDraw.Draw(img, "RGBA")
    # torn paper accent strips
    line(dr, [(66, 1464), (360, 1456), (620, 1462), (956, 1448)], INK, 3)
    line(dr, [(92, 1476), (486, 1469), (902, 1474)], VERM, 2)
    # ink brush splashes top corners
    for _ in range(20):
        x = random.choice([random.randint(70, 240), random.randint(790, 960)])
        y = random.randint(80, 280)
        r = random.uniform(1.2, 5)
        dr.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=random.choice([INK, VERM, ORANGE]) + (200,))
    # fine grain overlay & vignette
    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
    g = (np.random.rand(H, W, 1) - 0.5) * 20
    vig = ((np.abs(xx - W / 2) / (W / 2)) ** 2.2 + (np.abs(yy - H / 2) / (H / 2)) ** 2.2) * 14
    arr = (arr + g - vig[..., None]).clip(0, 255)
    out = Image.fromarray(arr.astype(np.uint8), "RGB").resize((BASE_W, BASE_H), Image.Resampling.LANCZOS)
    # subtle ink texture (unsharp)
    out = out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=2))
    out.save(OUT / "original_artwork.png", optimize=True)
    out.save(PUB / "original_artwork.png", optimize=True)
    out.save(IMGDIR / "rising-sun-sentinel.webp", quality=90, method=6)
    out.save(IMGDIR / "rising-sun-sentinel.jpg", quality=90)
    print("artwork saved", out.size, (OUT / "original_artwork.png").stat().st_size)


if __name__ == "__main__":
    make()
