"""Fast procedural Bokaro (Sector 4 / City Centre) district builder for T3_CITY_BokaroDistrict_v01.

Why this module exists: the first version created 4,000+ individual bpy.ops primitives and spent
>16 minutes inside join(); this version accumulates raw vertices/faces in Python and creates
one mesh object per material (~20 objects total), so build + export + render finishes quickly.

Data: OpenStreetMap road/park outlines from refs/city/osm_bokaro_sector4_600m.json
(© OpenStreetMap contributors, ODbL 1.0). All buildings, trees and street lamps are
procedural approximations and labelled as such in the asset manifest.
"""
import json
import math
import os
import random

import bpy

from t3lib import std_mats, mat, ROOT


class FastBatch:
    """Accumulates simple primitives into one mesh per material (flat-shaded, outward winding)."""

    def __init__(self):
        self.groups = {}
        self.counts = {"box": 0, "cyl": 0, "blob": 0}

    def _g(self, material):
        key = material.name
        g = self.groups.get(key)
        if g is None:
            g = {"mat": material, "verts": [], "faces": []}
            self.groups[key] = g
        return g

    def box(self, size, loc, material, rot_z=0.0):
        g = self._g(material)
        sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        c, s = math.cos(rot_z), math.sin(rot_z)
        base = len(g["verts"])
        lx, ly, lz = loc
        for dz in (-sz, sz):
            for dx, dy in ((-sx, -sy), (sx, -sy), (sx, sy), (-sx, sy)):
                g["verts"].append((lx + dx * c - dy * s, ly + dx * s + dy * c, lz + dz))
        for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            g["faces"].append((base + f[0], base + f[1], base + f[2], base + f[3]))
        self.counts["box"] += 1

    def cyl(self, radius, depth, loc, material, vertices=8, radius2=None, rot_z=0.0):
        g = self._g(material)
        n = int(vertices)
        r1 = radius
        r2 = radius if radius2 is None else radius2
        h = depth * 0.5
        base = len(g["verts"])
        lx, ly, lz = loc
        for ring_z, rr in ((-h, r1), (h, r2)):
            for i in range(n):
                a = 2 * math.pi * i / n + rot_z
                g["verts"].append((lx + rr * math.cos(a), ly + rr * math.sin(a), lz + ring_z))
        g["faces"].append(tuple([base] + [base + i for i in range(n - 1, 0, -1)]))
        g["faces"].append(tuple(base + n + i for i in range(n)))
        for i in range(n):
            j = (i + 1) % n
            g["faces"].append((base + i, base + j, base + n + j, base + n + i))
        self.counts["cyl"] += 1

    def blob(self, radius, loc, material, n=8, rings=3, scale_z=1.0):
        """Low-poly UV sphere (tree crown, etc.)."""
        g = self._g(material)
        base = len(g["verts"])
        lx, ly, lz = loc
        g["verts"].append((lx, ly, lz - radius * scale_z))
        for ri in range(1, rings):
            phi = math.pi * ri / rings
            z = -math.cos(phi) * radius * scale_z
            rr = math.sin(phi) * radius
            for i in range(n):
                a = 2 * math.pi * i / n
                g["verts"].append((lx + rr * math.cos(a), ly + rr * math.sin(a), lz + z))
        g["verts"].append((lx, ly, lz + radius * scale_z))
        top = len(g["verts"]) - 1
        ring0 = base + 1
        for i in range(n):
            j = (i + 1) % n
            g["faces"].append((base, ring0 + j, ring0 + i))
        for ri in range(rings - 2):
            a0 = ring0 + ri * n
            a1 = a0 + n
            for i in range(n):
                j = (i + 1) % n
                g["faces"].append((a0 + i, a0 + j, a1 + j, a1 + i))
        last = ring0 + (rings - 2) * n
        for i in range(n):
            j = (i + 1) % n
            g["faces"].append((last + i, last + j, top))
        self.counts["blob"] += 1

    def to_objects(self, prefix):
        objs = []
        for i, (key, g) in enumerate(self.groups.items()):
            me = bpy.data.meshes.new(f"{prefix}_{i}_mesh")
            me.from_pydata(g["verts"], [], g["faces"])
            me.update()
            ob = bpy.data.objects.new(f"{prefix}_{i}_{key.replace('T3_', '')}", me)
            bpy.context.collection.objects.link(ob)
            me.materials.append(g["mat"])
            objs.append(ob)
        return objs


def build_bokaro_city_fast(m=None):
    m = m or std_mats()
    osm_path = os.path.join(ROOT, "refs", "city", "osm_bokaro_sector4_600m.json")
    with open(osm_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    lat0, lng0 = 23.6683294, 86.1423326
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in data["elements"] if e["type"] == "node"}

    def xy(lat, lon):
        return ((lon - lng0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 110540)

    roads, areas = [], []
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

    batch = FastBatch()
    # ── materials ──────────────────────────────────────────────────────────────
    ground = mat("T3_City_Ground", "#6C7355", roughness=0.96)
    urban = mat("T3_City_UrbanBase", "#8A8578", roughness=0.95)
    asphalt = mat("T3_City_Asphalt", "#303237", roughness=0.93)
    shoulder = mat("T3_City_Shoulder", "#585752", roughness=0.92)
    marking = mat("T3_City_RoadMark", "#D9D6C8", roughness=0.8)
    park = mat("T3_City_Park", "#3C6B3A", roughness=0.96)
    water = mat("T3_City_Water", "#2C5A72", roughness=0.22, metallic=0.1)
    wall_mats = [mat("T3_City_Wall_A", "#D6C9B2", roughness=0.9), mat("T3_City_Wall_B", "#C6B297", roughness=0.9),
                 mat("T3_City_Wall_C", "#E1D8C7", roughness=0.9), mat("T3_City_Wall_D", "#A5A8AA", roughness=0.88),
                 mat("T3_City_Wall_E", "#C4875B", roughness=0.9)]
    roof = mat("T3_City_Roof", "#4E5054", roughness=0.9)
    tank = mat("T3_City_WaterTank", "#23262B", roughness=0.75)
    awning_cols = [mat("T3_City_Awning_Red", "#B63A2F", roughness=0.8), mat("T3_City_Awning_Blue", "#2F6BB5", roughness=0.8),
                   mat("T3_City_Awning_Orange", "#E28632", roughness=0.8), mat("T3_City_Awning_Green", "#3E7D32", roughness=0.8)]
    dark_win = mat("T3_City_Window", "#323B47", roughness=0.18, metallic=0.45)
    warm_win = mat("T3_City_WindowLit", "#FFD6A0", emission="#FFC98A", emission_strength=0.9, roughness=0.3)
    tree_trunk = mat("T3_City_TreeTrunk", "#5B4734", roughness=0.95)
    tree_crown = mat("T3_City_TreeCrown", "#3D6C39", roughness=0.95)
    lamp_glow = mat("T3_City_LampGlow", "#FFE0AF", emission="#FFD08E", emission_strength=5.0)
    pole = mat("T3_City_Pole", "#3C4048", metallic=0.6, roughness=0.5)

    # ── ground + urban core + OSM areas ───────────────────────────────────────
    batch.cyl(660, 0.5, (0, 0, -0.30), ground, vertices=72)
    batch.cyl(245, 0.08, (0, 0, -0.02), urban, vertices=64)
    for pts, t in areas:
        if max(math.hypot(x, y) for x, y in pts) > 700 or len(pts) < 3:
            continue
        cx = sum(q[0] for q in pts) / len(pts); cy = sum(q[1] for q in pts) / len(pts)
        w = max(q[0] for q in pts) - min(q[0] for q in pts)
        h = max(q[1] for q in pts) - min(q[1] for q in pts)
        if w < 5 or h < 5:
            continue
        is_water = ("water" in t or "waterway" in t or "pond" in str(t))
        m_poly = water if is_water else (park if ("leisure" in t or "forest" in str(t.get("landuse", ""))) else urban)
        batch.box((min(w, 400), min(h, 400), 0.04), (cx, cy, 0.02), m_poly)

    # ── road ribbons, shoulders and centre dashes ─────────────────────────────
    seg_count = 0
    for pts, width, hw, name in roads:
        for a, b in zip(pts[:-1], pts[1:]):
            ax, ay = a; bx, by = b
            dx, dy = bx - ax, by - ay
            ln = math.hypot(dx, dy)
            if ln < 0.2 or math.hypot((ax + bx) / 2, (ay + by) / 2) > 660:
                continue
            if ln > 160:  # skip absurdly long aggregated ways-segments
                continue
            ang = math.atan2(dy, dx)
            cx, cy = (ax + bx) / 2, (ay + by) / 2
            batch.box((ln + 0.6, width + 1.2, 0.05), (cx, cy, 0.03), shoulder, ang)
            batch.box((ln + 0.3, width, 0.06), (cx, cy, 0.065), asphalt, ang)
            if hw == "secondary":
                nd = max(1, int(ln // 10))
                for k in range(nd):
                    t = (k + 0.5) / nd
                    batch.box((2.2, 0.16, 0.012), (ax + dx * t, ay + dy * t, 0.100), marking, ang)
            seg_count += 1

    # road-distance helper (keeps buildings off carriageways)
    road_segs = []
    for pts, width, hw, name in roads:
        for a, b in zip(pts[:-1], pts[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if L < 0.2 or L > 200:
                continue
            road_segs.append((a[0], a[1], b[0] - a[0], b[1] - a[1], L * L, width))

    def dist_to_roads(x, y):
        best = 1e9
        for ax, ay, dx, dy, L2, width in road_segs:
            t = ((x - ax) * dx + (y - ay) * dy) / L2
            if t < 0.0:
                t = 0.0
            elif t > 1.0:
                t = 1.0
            d = math.hypot(x - (ax + t * dx), y - (ay + t * dy)) - width * 0.5
            if d < best:
                best = d
                if d < -3:
                    break
        return best

    # ── procedural city buildings ─────────────────────────────────────────────
    rng = random.Random(404)
    placed = []
    step = 18
    idx = 0
    for gx in range(-580, 581, step):
        for gy in range(-580, 581, step):
            x = gx + rng.uniform(-5, 5)
            y = gy + rng.uniform(-5, 5)
            r = math.hypot(x, y)
            if r > 595:
                continue
            if abs(x) < 27 and abs(y) < 25:  # Shree Mansion hero plot + plaza breathing room
                continue
            if -95 < x < 235 and -275 < y < -135:  # BSL cricket ground area
                continue
            if 75 < x < 245 and -325 < y < -65:    # stadium / grounds belt
                continue
            d = dist_to_roads(x, y)
            if d < 4.0:
                continue
            density = 0.72 if r < 190 else (0.52 if r < 350 else 0.30)
            if rng.random() > density:
                continue
            bw = rng.uniform(7.0, 14.5)
            bd = rng.uniform(6.5, 12.5)
            if any(abs(x - qx) < (bw + qw) * 0.5 and abs(y - qy) < (bd + qd) * 0.5 for qx, qy, qw, qd in placed):
                continue
            ang = rng.choice([0, 0, 0, math.pi / 2]) if r > 120 else rng.choice([0, math.pi / 2, math.radians(-8), math.radians(7)])
            # distance from CBD: taller clusters near City Centre, low-rise outskirts
            if r < 120:
                floors = rng.choices([1, 2, 3, 4, 5], weights=[0.08, 0.36, 0.30, 0.18, 0.08])[0]
            elif r < 260:
                floors = rng.choices([1, 2, 3, 4], weights=[0.16, 0.44, 0.28, 0.12])[0]
            else:
                floors = rng.choices([1, 2, 3], weights=[0.46, 0.42, 0.12])[0]
            height = 3.4 + floors * 3.05 + rng.uniform(-0.25, 0.55)
            wall = rng.choice(wall_mats)
            batch.box((bw, bd, height), (x, y, height * 0.5 + 0.05), wall, ang)
            batch.box((bw + 0.45, bd + 0.45, 0.28), (x, y, height + 0.15), roof, ang)
            if floors > 1:
                batch.box((bw + 0.25, bd + 0.25, 0.34), (x, y, height + 0.44), wall, ang)  # parapet band
            if rng.random() < 0.5:
                tx = x + rng.uniform(-bw * 0.28, bw * 0.28); ty = y + rng.uniform(-bd * 0.28, bd * 0.28)
                batch.cyl(0.55, 0.95, (tx, ty, height + 0.88), tank, vertices=8)
            # window strips on the street-facing (-y local) face, rotated with the building
            c, s = math.cos(ang), math.sin(ang)
            nwin = max(1, int(bw // 2.7))
            for fl in range(1, floors + 1):
                wz = 1.75 + (fl - 1) * 3.05
                lit_floor = rng.random() < 0.30
                for k in range(nwin):
                    lx = -bw * 0.5 + (k + 0.5) * (bw / nwin)
                    ly = -bd * 0.5 - 0.04
                    wx = x + lx * c - ly * s; wy = y + lx * s + ly * c
                    wm = warm_win if (lit_floor and rng.random() < 0.62) else dark_win
                    # thin window quad as a very flat box so both sides render
                    batch.box((min(1.15, bw / nwin * 0.62), 0.06, 1.30), (wx, wy, wz), wm, ang)
            if d < 9 and rng.random() < 0.42:
                lx, ly = 0.0, -bd * 0.5 - 0.42
                ax_ = x + lx * c - ly * s; ay_ = y + lx * s + ly * c
                batch.box((bw * 0.82, 0.85, 0.12), (ax_, ay_, 2.95), rng.choice(awning_cols), ang)
            placed.append((x, y, bw, bd))
            idx += 1

    # ── trees along secondary/residential roads + scattered green pockets ────
    t_idx = 0
    for pts, width, hw, name in roads:
        if hw not in ("secondary", "residential"):
            continue
        for a, b in zip(pts[:-1], pts[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            if ln < 10 or math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) > 520:
                continue
            nx, ny = -dy / ln, dx / ln
            count = int(ln // 22)
            for k in range(count):
                t = (k + 0.5) / max(1, count)
                for side in (-1, 1):
                    if rng.random() > 0.5:
                        continue
                    tx = a[0] + dx * t + nx * side * (width * 0.5 + 1.9)
                    ty = a[1] + dy * t + ny * side * (width * 0.5 + 1.9)
                    if math.hypot(tx, ty) > 540 or (abs(tx) < 21 and abs(ty) < 20):
                        continue
                    th = rng.uniform(2.1, 3.3)
                    batch.cyl(0.10, th, (tx, ty, th * 0.5), tree_trunk, vertices=6)
                    batch.blob(rng.uniform(1.0, 1.55), (tx, ty, th + 0.55), tree_crown, n=8, rings=3, scale_z=0.82)
                    t_idx += 1
    # small parks / green clusters in outskirts for a less uniform carpet
    for _ in range(46):
        ang = rng.uniform(0, math.tau); rr = rng.uniform(170, 560)
        gx, gy = math.cos(ang) * rr, math.sin(ang) * rr
        if abs(gx) < 30 and abs(gy) < 28:
            continue
        if dist_to_roads(gx, gy) < 8:
            continue
        for _ in range(rng.randint(2, 5)):
            tx = gx + rng.uniform(-11, 11); ty = gy + rng.uniform(-11, 11)
            th = rng.uniform(2.2, 3.6)
            batch.cyl(0.12, th, (tx, ty, th * 0.5), tree_trunk, vertices=6)
            batch.blob(rng.uniform(1.2, 1.9), (tx, ty, th + 0.6), tree_crown, n=8, rings=3, scale_z=0.82)
            t_idx += 1

    # ── street lamps on secondary roads ───────────────────────────────────────
    for pts, width, hw, name in roads:
        if hw != "secondary":
            continue
        for a, b in zip(pts[:-1], pts[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            if ln < 16 or ln > 200:
                continue
            nx, ny = -dy / ln, dx / ln
            count = int(ln // 36)
            for k in range(count):
                t = (k + 0.5) / max(1, count)
                lx = a[0] + dx * t + nx * (width * 0.5 + 1.1)
                ly = a[1] + dy * t + ny * (width * 0.5 + 1.1)
                if math.hypot(lx, ly) > 470 or (abs(lx) < 20 and abs(ly) < 20):
                    continue
                batch.cyl(0.06, 5.4, (lx, ly, 2.7), pole, vertices=6)
                batch.box((0.38, 0.20, 0.09), (lx, ly, 5.42), lamp_glow, math.atan2(dy, dx))

    objs = batch.to_objects("city")
    print(f"T3_CITY_FAST objects={len(objs)} primitives={batch.counts} buildings={idx} trees={t_idx} road_segs={seg_count}")
    return objs
