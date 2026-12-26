"""Generate original procedural PBR textures for Club T3 GYM 3D assets.
All outputs are generated in-house (no third-party textures). Run with system Python + Pillow + numpy.
"""
from pathlib import Path
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender" / "assets" / "textures"
OUT.mkdir(parents=True, exist_ok=True)
PUB = ROOT / "public" / "textures"
PUB.mkdir(parents=True, exist_ok=True)
random.seed(27)
np.random.seed(27)


def save(img, name, also_public=True):
    path = OUT / name
    img.save(path, optimize=True)
    if also_public:
        img.save(PUB / name, optimize=True)
    print(f"texture {name}: {img.size} {path.stat().st_size} bytes")


def normal_from_height(height_img, strength=3.0, name="normal.png", also_public=True):
    arr = np.asarray(height_img.convert("L"), dtype=np.float32) / 255.0
    dx = np.roll(arr, -1, axis=1) - np.roll(arr, 1, axis=1)
    dy = np.roll(arr, -1, axis=0) - np.roll(arr, 1, axis=0)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(arr)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= length; ny /= length; nz /= length
    rgb = np.stack([(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255], axis=-1)
    img = Image.fromarray(rgb.clip(0, 255).astype(np.uint8), "RGB")
    save(img, name, also_public)


def nlayer(w, h, blur=1.0, contrast=1.0):
    a = np.random.rand(h, w).astype(np.float32)
    img = Image.fromarray((a * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(blur))
    arr = (np.asarray(img, dtype=np.float32) - 128) * contrast + 128
    return arr.clip(0, 255)


# ── wood laminate flooring (tileable 1024) ──────────────────────────────────
def make_wood_floor():
    W = H = 1024
    img = Image.new("RGB", (W, H), (150, 94, 52))
    height = Image.new("L", (W, H), 128)
    dr = ImageDraw.Draw(img); dh = ImageDraw.Draw(height)
    rows = 8
    ph = H // rows
    base_tones = [(166, 102, 56), (176, 112, 66), (154, 91, 50), (188, 126, 78), (143, 83, 45), (173, 108, 62)]
    for r in range(rows):
        y0 = r * ph
        # staggered joint positions, wrapped for seamless
        xj = int((r * 293 + 137) % W)
        for (a, b) in [(0, xj), (xj, W)]:
            if b <= a: continue
            tone = base_tones[(r * 3 + (a // 100)) % len(base_tones)]
            var = random.randint(-8, 8)
            col = tuple(max(0, min(255, c + var)) for c in tone)
            dr.rectangle([a, y0, b, y0 + ph - 1], fill=col)
            dh.rectangle([a, y0, b, y0 + ph - 1], fill=random.randint(122, 134))
            # grain lines
            for k in range(16):
                gy = y0 + random.randint(4, ph - 5)
                x = a + random.randint(0, 30)
                pts = []
                amp = random.uniform(0.5, 2.8)
                freq = random.uniform(0.012, 0.035)
                phase = random.uniform(0, 6.28)
                while x < b - 4:
                    pts.append((x, gy + math.sin(x * freq + phase) * amp + random.uniform(-0.6, 0.6)))
                    x += 12
                shade = random.choice([-20, -14, -10, 8, 12])
                gcol = tuple(max(0, min(255, c + shade)) for c in col)
                if len(pts) > 1:
                    dr.line(pts, fill=gcol, width=1)
        # horizontal plank seams
        dr.line([(0, y0), (W, y0)], fill=(74, 42, 24), width=3)
        dr.line([(0, y0 + 2), (W, y0 + 2)], fill=(196, 136, 88), width=1)
        dh.line([(0, y0), (W, y0)], fill=30, width=4)
        dh.line([(0, y0 + 3), (W, y0 + 3)], fill=160, width=1)
        # vertical joints
        for x in (xj,):
            dr.line([(x, y0 + 2), (x, y0 + ph - 2)], fill=(78, 45, 26), width=2)
            dh.line([(x, y0), (x, y0 + ph)], fill=40, width=3)
    # subtle noise overlay
    arr = np.asarray(img, dtype=np.float32)
    noise = (np.random.rand(H, W, 1) - 0.5) * 12 + (nlayer(W, H, 1.2, 1.0)[..., None] - 128) * 0.45
    arr = (arr + noise).clip(0, 255)
    # gentle vignette-free brightness banding for laminate shine
    save(Image.fromarray(arr.astype(np.uint8), "RGB"), "wood_floor.png")
    normal_from_height(height.filter(ImageFilter.GaussianBlur(0.6)), strength=2.6, name="wood_floor_n.png")


# ── dark speckled rubber floor (tileable 512) ───────────────────────────────
def make_rubber():
    W = H = 512
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:] = (43, 45, 49)
    grain = (np.random.rand(H, W, 1) - 0.5) * 20
    base += grain
    # coloured rubber flecks
    img = Image.fromarray(base.clip(0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(img)
    for _ in range(900):
        x, y = random.randint(0, W - 1), random.randint(0, H - 1)
        s = random.choice([1, 1, 2, 2, 3])
        c = random.choice([(95, 98, 104), (118, 120, 126), (24, 25, 28), (72, 75, 80), (84, 96, 80), (104, 92, 80), (88, 92, 112)])
        dr.ellipse([x, y, x + s, y + s], fill=c)
    arr = np.asarray(img.filter(ImageFilter.GaussianBlur(0.45)), dtype=np.float32)
    save(Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGB"), "rubber_floor.png")
    h = Image.fromarray(np.asarray(img.convert("L").filter(ImageFilter.GaussianBlur(1.0))), "L")
    normal_from_height(h, strength=1.2, name="rubber_floor_n.png")


# ── artificial turf (tileable 512) ──────────────────────────────────────────
def make_turf():
    W = H = 512
    img = Image.new("RGB", (W, H), (40, 92, 44))
    dr = ImageDraw.Draw(img)
    # dense short blades
    for _ in range(11000):
        x = random.randint(0, W - 1); y = random.randint(0, H - 1)
        ln = random.randint(3, 8); ang = random.uniform(-0.55, 0.55) + (0.0 if random.random() < 0.7 else 0.4)
        x2 = (x + math.sin(ang) * ln) % W
        y2 = (y + math.cos(ang) * ln) % H
        green = random.choice([(45, 104, 48), (58, 122, 55), (34, 80, 38), (73, 136, 62), (51, 110, 46), (30, 72, 34), (83, 145, 68)])
        dr.line([(x, y), (x2, y2)], fill=green, width=1)
    for _ in range(250):
        x, y = random.randint(0, W), random.randint(0, H)
        dr.ellipse([x, y, x + 2, y + 2], fill=(30, 32, 30))
    save(img.filter(ImageFilter.GaussianBlur(0.35)), "turf.png")
    normal_from_height(img.convert("L").filter(ImageFilter.GaussianBlur(1.1)), strength=1.3, name="turf_n.png")


# ── warm beige stucco (tileable 512) ────────────────────────────────────────
def make_stucco():
    W = H = 512
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:] = (205, 190, 163)
    broad = nlayer(W, H, 12, 1.6)[..., None] - 128
    mid = nlayer(W, H, 2.6, 1.0)[..., None] - 128
    fine = (np.random.rand(H, W, 1) - 0.5) * 18
    arr = (base + broad * 0.22 + mid * 0.28 + fine).clip(0, 255)
    save(Image.fromarray(arr.astype(np.uint8), "RGB"), "stucco.png")
    h = Image.fromarray(((broad * 0.3 + mid + fine * 0.8) + 128).clip(0, 255).astype(np.uint8)[..., 0], "L")
    normal_from_height(h, strength=2.2, name="stucco_n.png")


# ── charcoal cladding / rubberised gym flooring accent (512) ────────────────
def make_charcoal():
    W = H = 512
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:] = (25, 26, 29)
    fine = (np.random.rand(H, W, 1) - 0.5) * 9
    arr = (base + fine).clip(0, 255)
    img = Image.fromarray(arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(img)
    # horizontal panel joints every 128px
    for y in range(0, H, 128):
        dr.line([(0, y), (W, y)], fill=(12, 12, 14), width=3)
        dr.line([(0, y + 3), (W, y + 3)], fill=(46, 48, 52), width=1)
    save(img, "charcoal_panel.png")


# ── brushed steel roughness / subtle metal streaks (512) ────────────────────
def make_brushed_metal():
    W = H = 512
    arr = np.zeros((H, W, 3), dtype=np.float32)
    streaks = np.random.rand(H, 1) * 30 - 15
    noise = (np.random.rand(H, W) - 0.5) * 8
    val = (168 + streaks + noise).clip(0, 255)
    arr[..., 0] = val; arr[..., 1] = val; arr[..., 2] = val * 1.02
    save(Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGB"), "brushed_steel.png")


# ── climbing hold / yoga cork? (skip) ────────────────────────────────────────

if __name__ == "__main__":
    make_wood_floor()
    make_rubber()
    make_turf()
    make_stucco()
    make_charcoal()
    make_brushed_metal()
    print("done")
