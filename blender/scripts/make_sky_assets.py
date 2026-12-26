"""Procedural golden-hour cloud + sky textures for T3_CITY_SkyAtmosphere (original, in-house).

All textures are generated from scratch with NumPy + Pillow (no third-party imagery).
v2: domain-warped cumulus banks with guaranteed zero-alpha card borders, stronger
shadow-to-highlight ramp, separate radial sun halo sprite.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender" / "assets" / "textures"
PUB = ROOT / "public" / "textures"
OUT.mkdir(parents=True, exist_ok=True)
PUB.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(2026)


def save(img, name, also_public=True):
    img.save(OUT / name, optimize=True)
    if also_public:
        img.save(PUB / name, optimize=True)
    print("sky texture", name, img.size, (OUT / name).stat().st_size)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-8), 0, 1)
    return t * t * (3 - 2 * t)


def value_noise_grid(cells_y, cells_x, seed):
    r = np.random.default_rng(seed)
    # tile a little margin so warped sampling never runs out of range
    g = r.random((cells_y + 2, cells_x + 2), dtype=np.float32)
    return g


def sample_grid(g, ys, xs):
    """Bilinear sample a padded tileable grid with wrap (indices inside 1..n)."""
    cy, cx = g.shape[0] - 2, g.shape[1] - 2
    ys = np.mod(ys, cy) + 1.0
    xs = np.mod(xs, cx) + 1.0
    yi = np.floor(ys).astype(int)
    xi = np.floor(xs).astype(int)
    yf = (ys - yi).astype(np.float32)
    xf = (xs - xi).astype(np.float32)
    yf = yf * yf * (3 - 2 * yf)
    xf = xf * xf * (3 - 2 * xf)
    y0 = yi % (cy + 2) if False else yi
    x0 = xi
    a = g[y0, x0]
    b = g[y0, x0 + 1]
    c = g[y0 + 1, x0]
    d = g[y0 + 1, x0 + 1]
    top = a * (1 - xf) + b * xf
    bot = c * (1 - xf) + d * xf
    return top * (1 - yf) + bot * yf


def fbm_warped(H, W, cells_y, cells_x, octaves, seed, gain=0.52, warp=0.0):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = yy / H
    u = xx / W
    # warp fields (low frequency), independent per axis
    if warp > 0:
        wy = fbm_warped(H, W, 2, 3, 3, seed + 900, gain=0.5, warp=0.0) - 0.5
        wx = fbm_warped(H, W, 2, 3, 3, seed + 1300, gain=0.5, warp=0.0) - 0.5
        u = u + wx * warp
        v = v + wy * warp * (H / W) * 2.0
    total = np.zeros((H, W), np.float32)
    amp = 1.0
    norm = 0.0
    cy, cx = cells_y, cells_x
    for o in range(octaves):
        g = value_noise_grid(int(cy) + 2, int(cx) + 2, seed + o * 17)
        total += amp * sample_grid(g, v * cy, u * cx)
        norm += amp
        amp *= gain
        cy *= 2
        cx *= 2
    return total / norm


def make_cloud_bank(name, W, H, seed, threshold=0.55, soft=0.11, cells_y=3, cells_x=5, octaves=6,
                    warm=(255, 240, 214), mid=(246, 176, 140), cool=(84, 74, 128),
                    warp=0.10, lift=0.0, base_heavy=0.30, margin_x=0.16, margin_y=0.15,
                    shade_gain=2.6, lit_bias=0.0, blur=2.0):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / W
    v = yy / H  # 0 = top of card
    # billowy base field
    f = fbm_warped(H, W, cells_y, cells_x, octaves, seed, gain=0.54, warp=warp)
    # flatter, greyer bases: slightly denser toward bottom of each bank
    f = f + (v - 0.5) * base_heavy
    # cloud clusters: more defined puffs than a continent
    dens = f + lift
    # crisp but anti-aliased alpha edge
    a_raw = smoothstep(threshold, threshold + soft, dens)
    # guarantee alpha == 0 on every border (no visible card seams when overlapped)
    fx = smoothstep(0.0, margin_x, u) * smoothstep(0.0, margin_x, 1.0 - u)
    fy = smoothstep(0.0, margin_y, v) * smoothstep(0.0, margin_y, 1.0 - v)
    fall = (fx * fy) ** 0.85
    alpha = np.clip(a_raw * fall, 0, 1)
    # erode puffs: soften with a small blur, then re-clip tiny fringes to zero
    alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(blur)),
                       dtype=np.float32) / 255.0
    alpha = smoothstep(0.015, 0.50, alpha) * fall
    # ── shading: upper-left sun, thick bases in cool shadow ────────────────
    d_img = Image.fromarray(np.clip((dens - 0.25) / 0.6 * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(2.0))
    dsm = np.asarray(d_img, dtype=np.float32) / 255.0
    gy, gx = np.gradient(dsm)
    # slope facing the light (upper-left) is brighter
    lit_slope = (-gx * 0.78 - gy * 0.62)
    # thickness proxy: where density is far over threshold near the bottom → shadow
    thick = np.clip((dens - threshold) / 0.28, 0, 1)
    billow = np.asarray(Image.fromarray(np.clip(fbm_warped(H, W, cells_y * 3, cells_x * 3, 4, seed + 31,
                                                                gain=0.5, warp=0.05) * 255, 0, 255).astype(np.uint8), "L")
                        .filter(ImageFilter.GaussianBlur(2.5)), dtype=np.float32) / 255.0
    hgt = 1.0 - v  # 1 at top of card
    light = 0.56 + lit_slope * shade_gain * 7.0 + (billow - 0.5) * 0.95 + (hgt - 0.5) * 0.34
    light = light - thick * (0.20 + 0.30 * smoothstep(0.30, 0.95, v)) + lit_bias
    light = np.clip(light, 0.0, 1.0)
    w_col = np.array(warm, np.float32); m_col = np.array(mid, np.float32); c_col = np.array(cool, np.float32)
    # two-stage ramp: shadow -> mid -> highlight
    l3 = light[..., None]
    lo = c_col + (m_col - c_col) * smoothstep(0.0, 0.55, l3)
    hi = m_col + (w_col - m_col) * smoothstep(0.52, 1.0, l3)
    col = np.where(l3 < 0.55, lo, hi)
    # thin edge rim light on sun-facing fringe
    rim = np.clip(np.gradient(dsm, axis=0) * -8.0, 0, 1) * 0.18
    col = np.clip(col + rim[..., None] * np.array((255, 232, 205), np.float32), 0, 255)
    rgba = np.dstack([col, np.clip(alpha, 0, 1) * 255]).astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA")
    r, g, b, a = img.split()
    rgb = Image.merge("RGB", (r, g, b)).filter(ImageFilter.GaussianBlur(0.6))
    img = Image.merge("RGBA", (*rgb.split(), a))
    save(img, name)


def make_sun_halo(name="sun_halo.png", size=256):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    c = (size - 1) / 2
    r = np.sqrt((xx - c) ** 2 + (yy - c) ** 2) / (size * 0.5)
    core = np.clip(1 - r / 0.22, 0, 1) ** 1.6
    glow = np.clip(1 - r, 0, 1) ** 2.6
    a = np.clip(core * 0.95 + glow * 0.55, 0, 1) * smoothstep(1.0, 0.82, r)
    col = np.zeros((size, size, 3), np.float32)
    col[..., 0] = 255
    col[..., 1] = 190 + 50 * core
    col[..., 2] = 110 + 110 * core
    rgba = np.dstack([col.clip(0, 255), a * 255]).astype(np.uint8)
    save(Image.fromarray(rgba, "RGBA"), name)


def make_sky_gradient(name="sky_golden_hour.png", W=1280, H=1024):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = yy / H  # 0 = zenith, 1 = horizon (image bottom)
    # richer golden-hour sweep: deep indigo zenith → cobalt → lavender → coral → amber
    stops = [(0.0, (5, 9, 36)), (0.22, (12, 26, 80)), (0.42, (32, 58, 134)), (0.56, (92, 82, 160)),
             (0.68, (186, 92, 122)), (0.79, (240, 108, 62)), (0.90, (255, 150, 62)), (1.0, (255, 182, 92))]
    col = np.zeros((H, W, 3), np.float32)
    for i in range(len(stops) - 1):
        v0, c0 = stops[i]; v1, c1 = stops[i + 1]
        m = (v >= v0) & (v <= v1)
        t = ((v - v0) / max(v1 - v0, 1e-5))[..., None]
        seg = np.array(c0, np.float32) * (1 - t) + np.array(c1, np.float32) * t
        col[m] = seg[m]
    # sun glow on the horizon (u=0.30 ≈ azimuth 108°, aligned with the 3D sun sprite in build_sky_deck)
    sx, sy = 0.30 * W, 0.80 * H
    d = np.sqrt(((xx - sx) / (0.36 * W)) ** 2 + ((yy - sy) / (0.26 * H)) ** 2)
    col += (np.clip(1 - d, 0, 1) ** 2.6)[..., None] * np.array((255, 118, 46), np.float32) * 0.42
    d2 = np.sqrt(((xx - sx) / (0.14 * W)) ** 2 + ((yy - sy) / (0.11 * H)) ** 2)
    col += (np.clip(1 - d2, 0, 1) ** 2.2)[..., None] * np.array((255, 186, 112), np.float32) * 0.34
    # soft high-altitude cirrus streaks (only upper/mid sky, kept subtle and non-wrapping)
    yy2, xx2 = np.mgrid[0:H, 0:W].astype(np.float32)
    cu = xx2 / W
    cv = yy2 / H
    cir = np.zeros((H, W), np.float32)
    amp = 1.0; norm = 0.0
    for o, (cy_, cx_) in enumerate(((3, 8), (6, 16), (12, 32), (24, 64))):
        g = value_noise_grid(cy_ + 2, cx_ + 2, 700 + o * 31)
        # stretch horizontally: sample rows very slowly, columns at noise scale
        cir += amp * sample_grid(g, np.clip(cv * cy_ * 0.55, 0, cy_ - 0.01), cu * cx_ + cv * 1.4)
        norm += amp; amp *= 0.55
    cir = cir / norm
    c_mask = smoothstep(0.55, 0.74, cir) * smoothstep(0.70, 0.28, v) * 0.34
    ccol = np.array((255, 210, 190), np.float32) * (0.55 + 0.45 * (1 - v[..., None])) + (v[..., None] * np.array((118, 102, 152), np.float32))
    col = col * (1 - c_mask[..., None]) + ccol * c_mask[..., None]
    # subtle vignette toward zenith edges for depth + dithering
    col *= (1.0 - 0.10 * smoothstep(0.45, 0.0, v))[..., None]
    col += (rng.random((H, W, 1)).astype(np.float32) - 0.5) * 3
    save(Image.fromarray(col.clip(0, 255).astype(np.uint8), "RGB"), name)


def make_flipped(src_name, dst_name):
    """Mirror an RGBA texture horizontally (extra cloud variety without reusing identical cards)."""
    im = Image.open(OUT / src_name).convert("RGBA")
    flip = im.transpose(Image.FLIP_LEFT_RIGHT)
    save(flip, dst_name)
    return dst_name


if __name__ == "__main__":
    make_sky_gradient()
    # main cumulus bank: bright lit tops, violet bases, zero-alpha borders
    make_cloud_bank("cloud_bank_a.png", 1024, 512, 11, threshold=0.535, soft=0.10, cells_y=3, cells_x=5, octaves=6,
                    warp=0.12, base_heavy=0.22, shade_gain=2.3, blur=2.2,
                    warm=(255, 226, 180), mid=(228, 126, 96), cool=(54, 46, 100))
    # deeper, cooler bank for the back layer (silhouette against the sun)
    make_cloud_bank("cloud_bank_b.png", 1024, 512, 29, threshold=0.545, soft=0.12, cells_y=4, cells_x=4, octaves=6,
                    warp=0.14, base_heavy=0.34, shade_gain=2.6, blur=2.4,
                    warm=(255, 200, 150), mid=(188, 98, 108), cool=(42, 38, 88), lift=-0.01)
    # thin wispy layer
    make_cloud_bank("cloud_wisp.png", 1024, 384, 53, threshold=0.55, soft=0.14, cells_y=2, cells_x=4, octaves=5,
                    warp=0.16, base_heavy=0.10, shade_gain=1.5, blur=3.0, margin_x=0.2, margin_y=0.18,
                    warm=(255, 224, 190), mid=(232, 134, 118), cool=(92, 74, 146))
    make_flipped("cloud_bank_a.png", "cloud_bank_a_flip.png")
    make_flipped("cloud_bank_b.png", "cloud_bank_b_flip.png")
    make_flipped("cloud_wisp.png", "cloud_wisp_flip.png")
    make_sun_halo()
    print("sky assets done")
