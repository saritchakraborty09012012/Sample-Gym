"""Generates original in-house textures for the Shree Mansion night-street exterior (T3_CITY_ShreeMansion_v01).

All artwork is drawn procedurally with Pillow using OFL fonts (Saira Condensed, Manrope, Playfair Display,
Great Vibes) — no photographs, third-party logo files or copied pixels. Tenant names on the two sign
bands (Kisna, IPEC) are plain typographic wayfinding recreations requested by the gym owner so the real
building is identifiable; Club T3 GYM signage is the client's own brand.

Run: python blender/scripts/make_mansion_textures.py
Outputs to blender/assets/textures/mansion_*.{jpg,png}
"""
import math
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TEX = os.path.join(ROOT, "blender", "assets", "textures")
FONTS = os.path.join(ROOT, "blender", "assets", "fonts")
os.makedirs(TEX, exist_ok=True)

SAIRA_BLACK = "SairaCondensed-Black.ttf"
SAIRA_BOLD = "SairaCondensed-Bold.ttf"
SAIRA_XBOLD = "SairaCondensed-ExtraBold.ttf"
SAIRA_SEMI = "SairaCondensed-SemiBold.ttf"
MANROPE = "Manrope-Variable.ttf"
PLAYFAIR = "PlayfairDisplay.ttf"
VIBES = "GreatVibes-Regular.ttf"

WHITE = (248, 250, 255, 255)
VOLT = (214, 243, 58, 255)
CREAM = (255, 241, 216, 255)


def font(name, size, variation=None):
    f = ImageFont.truetype(os.path.join(FONTS, name), int(size))
    if variation:
        try:
            f.set_variation_by_name(variation)
        except Exception:
            try:
                axes = {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700, "ExtraBold": 800, "Black": 900}
                f.set_variation_by_axes([axes.get(variation, 700)])
            except Exception:
                pass
    return f


def text_layer(text, fnt, fill=WHITE, tracking=0, stroke_width=0, stroke_fill=None, pad=30, italic=0.0):
    widths = [fnt.getlength(ch) for ch in text]
    tw = int(sum(widths) + tracking * max(0, len(text) - 1))
    asc, desc = fnt.getmetrics()
    th = asc + desc
    layer = Image.new("RGBA", (tw + pad * 2 + 80, th + pad * 2 + 80), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x = pad + 40
    for ch, w in zip(text, widths):
        d.text((x, pad + 40), ch, font=fnt, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)
        x += w + tracking
    if italic:
        yb = layer.size[1] - pad
        layer = layer.transform(layer.size, Image.AFFINE, (1, italic, -italic * yb, 0, 1, 0), Image.BICUBIC)
    bbox = layer.getbbox()
    return layer.crop(bbox) if bbox else layer


def put(base, layer, center=None, topleft=None, glow_radius=0, glow_tint=(120, 170, 255), glow_strength=1.0,
        glow_passes=1):
    if center is not None:
        pos = (int(center[0] - layer.size[0] / 2), int(center[1] - layer.size[1] / 2))
    else:
        pos = (int(topleft[0]), int(topleft[1]))
    if glow_radius > 0:
        a0 = layer.split()[3]
        for _ in range(glow_passes):
            glow = Image.new("RGB", base.size, (0, 0, 0))
            a = a0.filter(ImageFilter.GaussianBlur(glow_radius))
            if glow_strength != 1.0:
                a = a.point(lambda v: min(255, int(v * glow_strength)))
            col = Image.new("RGB", layer.size, glow_tint)
            glow.paste(col, pos, a)
            base.paste(ImageChops.add(base, glow))
    base.paste(layer, pos, layer)
    return pos


def tracked_line(text, fnt, fill, target_w, pad=6, stroke_width=0, stroke_fill=None):
    """Single line of text whose character tracking is fitted to a target pixel width."""
    base_l = text_layer(text, fnt, fill, tracking=0, pad=pad, stroke_width=stroke_width, stroke_fill=stroke_fill)
    n = max(1, len(text) - 1)
    tr = (target_w - base_l.size[0]) / n
    return text_layer(text, fnt, fill, tracking=tr, pad=pad, stroke_width=stroke_width, stroke_fill=stroke_fill)


def wide_text(text, fnt, fill, scale_x=1.0, tracking=0.0, pad=20, stroke_width=0, stroke_fill=None, italic=0.0):
    """Extended display lettering: each glyph is rendered at a shared baseline, stretched horizontally,
    then laid out with tracking (used for the wide KISNA / IPEC wordmarks)."""
    asc, desc = fnt.getmetrics()
    gh = asc + desc + 56
    glyphs = []
    for ch in text:
        if ch == " ":
            glyphs.append(None)
            continue
        w = max(1, int(fnt.getlength(ch) + stroke_width * 2) + 64)
        tmp = Image.new("RGBA", (w, gh), (0, 0, 0, 0))
        td = ImageDraw.Draw(tmp)
        td.text((32, 20), ch, font=fnt, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)
        bb = tmp.getbbox()
        if not bb:
            continue
        tmp = tmp.crop((bb[0], 0, bb[2], gh))
        tw = max(1, int(round(tmp.size[0] * scale_x)))
        tmp = tmp.resize((tw, tmp.size[1]), Image.LANCZOS)
        glyphs.append(tmp)
    space_w = int(fnt.getlength(" ") * max(1.0, scale_x * 0.8))
    n_gaps = max(0, len(glyphs) - 1)
    total_w = sum((g.size[0] if g is not None else space_w) for g in glyphs) + int(round(tracking * n_gaps))
    total_h = gh
    layer = Image.new("RGBA", (total_w + pad * 2 + 8, total_h + pad * 2 + 8), (0, 0, 0, 0))
    x = float(pad + 4)
    for g in glyphs:
        if g is None:
            x += space_w + tracking
            continue
        layer.alpha_composite(g, (int(round(x)), pad + 4))
        x += g.size[0] + tracking
    if italic:
        yb = layer.size[1] - pad
        layer = layer.transform(layer.size, Image.AFFINE, (1, italic, -italic * yb, 0, 1, 0), Image.BICUBIC)
    bb = layer.getbbox()
    return layer.crop(bb) if bb else layer


def natural_wide_width(text, fnt, scale_x, stroke_width=0):
    asc, desc = fnt.getmetrics()
    gh = asc + desc + 56
    total = 0
    for ch in text:
        if ch == " ":
            total += int(fnt.getlength(" ") * max(1.0, scale_x * 0.8))
            continue
        w = max(1, int(fnt.getlength(ch) + stroke_width * 2) + 64)
        tmp = Image.new("RGBA", (w, gh), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).text((32, 20), ch, font=fnt, fill=(255, 255, 255, 255), stroke_width=stroke_width, stroke_fill=(255, 255, 255, 255))
        bb = tmp.getbbox()
        if bb:
            total += int(round((bb[2] - bb[0]) * scale_x))
    return total


def vgrad(w, h, top, bottom):
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return img


def radial_glow_layer(w, h, cx, cy, rx, ry, color, strength=1.0):
    """Soft additive radial light (RGB black background)."""
    img = Image.new("RGB", (w, h), (0, 0, 0))
    px = img.load()
    r, g, b = color
    x0, x1 = max(0, int(cx - rx * 1.8)), min(w, int(cx + rx * 1.8))
    y0, y1 = max(0, int(cy - ry * 1.8)), min(h, int(cy + ry * 1.8))
    for y in range(y0, y1):
        dy = (y - cy) / ry
        for x in range(x0, x1):
            dx = (x - cx) / rx
            d2 = dx * dx + dy * dy
            if d2 < 3.2:
                v = max(0.0, 1.0 - d2 / 3.2) ** 2 * strength
                px[x, y] = (int(r * v), int(g * v), int(b * v))
    return img


def save_jpg(img, name, quality=93):
    path = os.path.join(TEX, name)
    img.convert("RGB").save(path, quality=quality, subsampling=1, optimize=True)
    print("wrote", name, img.size, os.path.getsize(path) // 1024, "KB")


def save_png(img, name):
    path = os.path.join(TEX, name)
    img.save(path, optimize=True)
    print("wrote", name, img.size, os.path.getsize(path) // 1024, "KB")


# ══════════════════════════════════════════════════════════════════════════════
# 1. KISNA navy fascia — fairy lights + luminescent serif lettering + emblem
# ══════════════════════════════════════════════════════════════════════════════
def make_kisna_fascia():
    W, H = 4096, 512  # 8:1 for the 15.2 m x 1.9 m fascia
    # deep navy backlit panel (darker than v1 so white letters carry the contrast / bloom)
    base = vgrad(W, H, (12, 28, 66), (4, 10, 26))
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.60, H * 0.42, W * 0.34, H * 0.85, (8, 20, 56), 0.75)))
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.20, H * 0.47, W * 0.10, H * 0.68, (8, 18, 48), 0.55)))
    d = ImageDraw.Draw(base)
    for x in range(0, W, 256):
        d.line([(x, 0), (x, H)], fill=(3, 8, 22), width=2)
        d.line([(x + 2, 0), (x + 2, H)], fill=(18, 38, 80), width=1)
    for y in (3, H - 4):
        d.line([(0, y), (W, y)], fill=(2, 5, 14), width=3)

    # fairy-light curtain: irregular vertical strings + swaying top garland + bottom edge row
    rng = random.Random(23)
    halo = Image.new("RGB", (W, H), (0, 0, 0))
    hd = ImageDraw.Draw(halo)
    core = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(core)
    pts = []
    n_str = 56
    for i in range(n_str):
        x = int((i + 0.5) / n_str * W + rng.uniform(-14.0, 14.0))
        drop = H * rng.uniform(0.46, 0.985)
        step = rng.uniform(36.0, 46.0)
        y = 8.0 + rng.uniform(0.0, 10.0)
        while y < drop:
            pts.append((x + rng.uniform(-5.0, 5.0), y))
            y += step * rng.uniform(0.88, 1.12)
    for i in range(156):
        x = (i + 0.5) / 156 * W + rng.uniform(-3.0, 3.0)
        sw = 9.0 * abs(math.sin(x / W * math.pi * 19))
        pts.append((x, 9 + sw + rng.uniform(-1.2, 1.2)))
    for i in range(176):
        x = (i + 0.5) / 176 * W + rng.uniform(-3.0, 3.0)
        pts.append((x, H - 12 + 5.0 * abs(math.sin(x / W * math.pi * 13)) + rng.uniform(-1.0, 1.0)))
    for x, y in pts:
        rr = rng.uniform(0.85, 1.25)
        hd.ellipse([x - 8.6 * rr, y - 8.6 * rr, x + 8.6 * rr, y + 8.6 * rr], fill=(124, 70, 30))
        hd.ellipse([x - 4.4 * rr, y - 4.4 * rr, x + 4.4 * rr, y + 4.4 * rr], fill=(236, 162, 82))
        hd.ellipse([x - 2.4 * rr, y - 2.4 * rr, x + 2.4 * rr, y + 2.4 * rr], fill=(255, 224, 160))
        cd.ellipse([x - 1.9 * rr, y - 1.9 * rr, x + 1.9 * rr, y + 1.9 * rr], fill=(255, 246, 222, 235))
    halo = halo.filter(ImageFilter.GaussianBlur(5.0))
    base.paste(ImageChops.add(base, halo))
    base.paste(core, (0, 0), core)

    # quatrefoil lattice wreath with a serif K centre (original geometric mark, no copied logo artwork)
    ex, ey = W * 0.200, H * 0.470
    Rr = 152.0
    emb = Image.new("RGBA", (640, 640), (0, 0, 0, 0))
    ed = ImageDraw.Draw(emb)
    ec = 320.0
    white = (250, 246, 236, 255)
    gold = (255, 232, 184, 255)
    for k in range(12):
        ang = k * math.tau / 12
        cx, cy = ec + math.cos(ang) * Rr * 0.72, ec + math.sin(ang) * Rr * 0.72
        rad = Rr * 0.25
        pts2 = [(cx + math.cos(ang + j * math.pi / 2) * rad * (1.25 if j % 2 == 0 else 0.92),
                 cy + math.sin(ang + j * math.pi / 2) * rad * (1.25 if j % 2 == 0 else 0.92)) for j in range(4)]
        ed.line(pts2 + [pts2[0]], fill=gold, width=9, joint="curve")
    for k in range(6):
        ang = k * math.pi / 6 + math.pi / 12
        cx, cy = ec + math.cos(ang) * Rr * 0.34, ec + math.sin(ang) * Rr * 0.34
        rad = Rr * 0.20
        pts2 = [(cx + math.cos(ang + j * math.pi / 2) * rad, cy + math.sin(ang + j * math.pi / 2) * rad) for j in range(4)]
        ed.line(pts2 + [pts2[0]], fill=(150, 190, 255, 255), width=4, joint="curve")
    ed.ellipse([ec - Rr * 0.50, ec - Rr * 0.50, ec + Rr * 0.50, ec + Rr * 0.50], outline=white, width=10)
    for k in range(36):
        a = k * math.tau / 36
        px, py = ec + math.cos(a) * Rr * 0.60, ec + math.sin(a) * Rr * 0.60
        ed.ellipse([px - 4, py - 4, px + 4, py + 4], fill=gold)
    kf = font(PLAYFAIR, int(Rr * 0.80), "Black")
    kl = text_layer("K", kf, white, pad=6)
    put(emb, kl, center=(ec, ec - 6))
    target = int(H * 0.88)
    emb_s = emb.resize((target, target), Image.LANCZOS)
    put(base, emb_s, center=(ex, ey), glow_radius=10, glow_tint=(206, 150, 84), glow_strength=0.5)
    put(base, emb_s, center=(ex, ey))

    # KISNA extended serif wordmark
    f_k = font(PLAYFAIR, int(H * 0.60), "Bold")
    n_w = len("KISNA")
    nat = natural_wide_width("KISNA", f_k, 1.70)
    track = (W * 0.495 - nat) / (n_w - 1)
    l_k = wide_text("KISNA", f_k, (252, 252, 250, 255), scale_x=1.70, tracking=track, pad=10)
    kx, ky = W * 0.605, H * 0.385
    put(base, l_k, center=(kx, ky), glow_radius=12, glow_tint=(92, 134, 232), glow_strength=0.55)
    put(base, l_k, center=(kx, ky))

    # subtitles (widely tracked, generous size so they stay crisp at web size)
    l_sub = tracked_line("DIAMOND & GOLD JEWELLERY", font(MANROPE, int(H * 0.112), "Bold"), (248, 250, 255, 255), W * 0.495)
    put(base, l_sub, center=(kx + 2, H * 0.742), glow_radius=5, glow_tint=(70, 104, 196), glow_strength=0.35)
    put(base, l_sub, center=(kx + 2, H * 0.742))
    l_by = tracked_line("BY HARI KRISHNA GROUP", font(MANROPE, int(H * 0.078), "SemiBold"), (234, 240, 252, 255), W * 0.375)
    put(base, l_by, center=(kx + 2, H * 0.892), glow_radius=4, glow_tint=(60, 92, 180), glow_strength=0.3)
    put(base, l_by, center=(kx + 2, H * 0.892))
    save_jpg(base, "mansion_kisna_fascia.jpg", 93)


# ══════════════════════════════════════════════════════════════════════════════
# 2. IPEC red board
# ══════════════════════════════════════════════════════════════════════════════
def make_ipec_board():
    W, H = 4096, 288  # 14.2:1 for a 20 m x 1.4 m board
    base = vgrad(W, H, (128, 26, 36), (84, 14, 24))
    d = ImageDraw.Draw(base)
    for x in range(0, W, 512):
        d.line([(x, 0), (x, H)], fill=(74, 12, 20), width=2)
        d.line([(x + 2, 0), (x + 2, H)], fill=(136, 34, 44), width=1)
    sheen = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.polygon([(W * 0.30, 0), (W * 0.42, 0), (W * 0.37, H), (W * 0.25, H)], fill=(255, 255, 255, 7))
    base.paste(sheen, (0, 0), sheen)
    base = ImageChops.add(base, radial_glow_layer(W, H, W * 0.38, H * 0.3, W * 0.3, H * 0.9, (26, 10, 12), 0.6))
    # matte flex-cloth mottling + faint vertical folds
    rng_m = random.Random(505)
    mott = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(mott)
    for _ in range(90):
        x0 = rng_m.uniform(0, W)
        w0 = rng_m.uniform(18, 90)
        md.rectangle([x0, 0, x0 + w0, H], fill=(28, 8, 10, rng_m.randint(8, 26)))
    for _ in range(50):
        x0 = rng_m.uniform(0, W)
        w0 = rng_m.uniform(8, 34)
        md.rectangle([x0, 0, x0 + w0, H], fill=(255, 160, 150, rng_m.randint(5, 14)))
    base.paste(mott, (0, 0), mott)

    # left phone / website fragments (a slice of the real board's contact column)
    f_small = font(MANROPE, 22, "Bold")
    xl = int(W * 0.010)
    put(base, text_layer("6343", f_small, (232, 216, 212, 255), pad=6), topleft=(xl, int(H * 0.16)))
    put(base, text_layer("32381", f_small, (232, 216, 212, 255), pad=6), topleft=(xl, int(H * 0.42)))
    put(base, text_layer("okaro.com", font(MANROPE, 20, "SemiBold"), (232, 216, 212, 255), pad=6), topleft=(xl, int(H * 0.68)))

    # white rounded badge
    bx0, bx1 = int(W * 0.165), int(W * 0.590)
    by0, by1 = int(H * 0.085), int(H * 0.705)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sdw = ImageDraw.Draw(shadow)
    sdw.rounded_rectangle([bx0 + 3, by0 + 5, bx1 + 3, by1 + 5], radius=12, fill=(46, 6, 12, 130))
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    base.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(base)
    d.rounded_rectangle([bx0, by0, bx1, by1], radius=12, fill=(226, 222, 214))
    d.rounded_rectangle([bx0, by0, bx1, by1], radius=12, outline=(194, 190, 182), width=2)

    # emblem: original circular education seal (book, lamp flame, ring dots)
    ex, ey, er = W * 0.193, H * 0.385, H * 0.26
    d.ellipse([ex - er, ey - er, ex + er, ey + er], fill=(124, 20, 34))
    d.ellipse([ex - er * 0.87, ey - er * 0.87, ex + er * 0.87, ey + er * 0.87], fill=(18, 30, 68))
    for k in range(32):
        a = k * math.tau / 32
        px, py = ex + math.cos(a) * er * 0.935, ey + math.sin(a) * er * 0.935
        d.ellipse([px - 1.7, py - 1.7, px + 1.7, py + 1.7], fill=(245, 225, 200))
    d.ellipse([ex - er * 0.42, ey - er * 0.06, ex + er * 0.42, ey + er * 0.52], fill=(226, 92, 34))
    d.ellipse([ex - er * 0.25, ey - er * 0.46, ex + er * 0.25, ey + er * 0.26], fill=(246, 168, 54))
    d.ellipse([ex - er * 0.11, ey - er * 0.30, ex + er * 0.11, ey + er * 0.12], fill=(255, 240, 198))
    for sgn in (-1, 1):
        d.ellipse([ex + sgn * er * 0.30 - er * 0.22, ey - er * 0.02, ex + sgn * er * 0.30 + er * 0.22, ey + er * 0.40],
                  fill=(212, 78, 32))
    d.polygon([(ex - er * 0.50, ey + er * 0.36), (ex, ey + er * 0.48), (ex, ey + er * 0.66), (ex - er * 0.50, ey + er * 0.54)],
              fill=(246, 234, 208))
    d.polygon([(ex + er * 0.50, ey + er * 0.36), (ex, ey + er * 0.48), (ex, ey + er * 0.66), (ex + er * 0.50, ey + er * 0.54)],
              fill=(226, 210, 182))
    d.line([(ex, ey + er * 0.48), (ex, ey + er * 0.66)], fill=(120, 100, 80), width=2)

    # IPEC wide maroon serif
    f_ipec = font(PLAYFAIR, int(H * 0.60), "Black")
    nat = natural_wide_width("IPEC", f_ipec, 2.25)
    tr = (W * 0.255 - nat) / 3.0
    l_ipec = wide_text("IPEC", f_ipec, (116, 20, 30, 255), scale_x=2.25, tracking=tr, pad=8)
    ipec_cx = W * 0.425
    put(base, l_ipec, center=(ipec_cx, H * 0.36))
    put(base, text_layer("\u00ae", font(MANROPE, 17, "Bold"), (116, 20, 30, 255), pad=3), topleft=(int(ipec_cx + l_ipec.size[0] * 0.47), int(H * 0.13)))
    put(base, text_layer("Eduserve Pvt. Ltd.", font(MANROPE, 16, "Bold"), (112, 24, 34, 255), tracking=0.4, pad=4),
        topleft=(int(bx1 - 122), int(by1 - 26)))

    # tagline under badge
    l_tag = tracked_line("INSTITUTE OF PRE ENGINEERING COACHING", font(MANROPE, 25, "Bold"), (236, 222, 214, 255), W * 0.385)
    put(base, l_tag, center=(W * 0.378, H * 0.845))

    # right block: for IIT-JEE / JEE Advanced | JEE Main / XII Board | JSTSE | OLYMPIADS
    rx = W * 0.795
    l_for = text_layer("for", font(VIBES, 84), (234, 222, 212, 255), pad=8)
    l_je = text_layer("IIT-JEE", font(PLAYFAIR, 76, "Bold"), (230, 226, 220, 255), tracking=1, pad=8)
    total_w = l_for.size[0] + 14 + l_je.size[0]
    x0 = int(rx - total_w / 2)
    put(base, l_for, topleft=(x0, int(H * 0.075)))
    put(base, l_je, topleft=(x0 + l_for.size[0] + 14, int(H * 0.10)))
    l_r2 = tracked_line("JEE Advanced | JEE Main", font(MANROPE, 27, "Bold"), (234, 222, 214, 255), W * 0.215)
    put(base, l_r2, center=(rx, H * 0.585))
    l_r3 = tracked_line("XII Board | JSTSE | OLYMPIADS (Jr.)", font(MANROPE, 22, "SemiBold"), (222, 204, 198, 255), W * 0.245)
    put(base, l_r3, center=(rx, H * 0.80))

    d = ImageDraw.Draw(base)
    d.rectangle([0, 0, W, 4], fill=(92, 14, 24))
    d.rectangle([0, H - 5, W, H], fill=(62, 10, 18))
    save_jpg(base, "mansion_ipec_board.jpg", 93)


# ══════════════════════════════════════════════════════════════════════════════
# 3. CLUB T3 GYM hero sign band
# ══════════════════════════════════════════════════════════════════════════════
def make_gym_sign():
    W, H = 2432, 320  # 7.6:1 for the 7.6 m x 1.0 m backlit sign face
    # black backlit box, faint cool sheen, soft halo behind the lettering
    base = vgrad(W, H, (9, 10, 14), (3, 4, 7))
    base = ImageChops.add(base, radial_glow_layer(W, H, W * 0.47, H * 0.50, W * 0.34, H * 0.92, (13, 15, 22), 0.85))
    sheen = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.polygon([(W * 0.03, H), (W * 0.17, 0), (W * 0.25, 0), (W * 0.11, H)], fill=(120, 150, 215, 12))
    sd.polygon([(W * 0.62, H), (W * 0.72, 0), (W * 0.76, 0), (W * 0.66, H)], fill=(120, 150, 215, 8))
    base.paste(sheen, (0, 0), sheen)
    d = ImageDraw.Draw(base)
    d.rounded_rectangle([4, 4, W - 5, H - 5], radius=6, outline=(30, 32, 40), width=3)
    cy = H * 0.50

    # CLUB - bold white italic condensed
    f_club = font(SAIRA_BLACK, int(H * 0.50))
    l_club = text_layer("CLUB", f_club, (246, 250, 255, 255), tracking=2, pad=10, italic=0.18)
    put(base, l_club, center=(W * 0.168, cy + 4), glow_radius=9, glow_tint=(120, 150, 225), glow_strength=0.55)
    put(base, l_club, center=(W * 0.168, cy + 4))

    # T3 - oversized italic; volt-yellow T + white 3 with volt outline
    f_t = font(SAIRA_BLACK, int(H * 0.92))
    l_t = text_layer("T", f_t, (216, 244, 58, 255), pad=10, italic=0.20, stroke_width=2, stroke_fill=(244, 255, 200, 255))
    l_3 = text_layer("3", f_t, (250, 252, 255, 255), pad=10, italic=0.20, stroke_width=9, stroke_fill=(214, 244, 58, 255))
    gap = -int(H * 0.04)
    tw = l_t.size[0] + gap + l_3.size[0]
    th = max(l_t.size[1], l_3.size[1])
    l_t3 = Image.new("RGBA", (tw + 20, th + 12), (0, 0, 0, 0))
    l_t3.alpha_composite(l_t, (10, 6 + (th - l_t.size[1]) // 2))
    l_t3.alpha_composite(l_3, (10 + l_t.size[0] + gap, 6 + (th - l_3.size[1]) // 2))
    l_t3 = l_t3.crop(l_t3.getbbox())
    tx = W * 0.445
    put(base, l_t3, center=(tx, cy), glow_radius=12, glow_tint=(170, 190, 70), glow_strength=0.60)
    put(base, l_t3, center=(tx, cy))

    # GYM - volt yellow italic
    f_gym = font(SAIRA_BLACK, int(H * 0.62))
    l_gym = text_layer("GYM", f_gym, (216, 244, 60, 255), tracking=5, pad=10, italic=0.14, stroke_width=2,
                       stroke_fill=(240, 255, 170, 255))
    put(base, l_gym, center=(W * 0.745, cy + 2), glow_radius=12, glow_tint=(174, 210, 64), glow_strength=0.60)
    put(base, l_gym, center=(W * 0.745, cy + 2))
    save_jpg(base, "mansion_gym_sign.jpg", 94)


# ══════════════════════════════════════════════════════════════════════════════
# 4. Showroom display bays (illustrated jewellery posters — original vector-style art)
# ══════════════════════════════════════════════════════════════════════════════
def jewellery_motif(d, cx, cy, scale, gold=(212, 160, 58), accent=(32, 92, 120), rng=None):
    """Hanging necklace arcs with pendants + earrings."""
    rng = rng or random.Random(1)
    for i, (rad, lw) in enumerate(((1.00, 7), (0.82, 5), (0.64, 4))):
        bbox = [cx - rad * scale, cy - rad * scale * 0.95, cx + rad * scale, cy + rad * scale * 0.95]
        d.arc(bbox, start=12, end=168, fill=gold, width=int(lw * scale / 90 + 2))
    # beads
    for i in range(15):
        a = math.radians(20 + i * 10)
        r = 0.90 * scale
        px = cx + math.cos(a) * r
        py = cy + math.sin(a) * r * 0.93
        rr = max(2.0, scale * 0.038)
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(246, 214, 120))
        d.ellipse([px - rr * 0.4, py - rr * 0.4, px + rr * 0.2, py + rr * 0.2], fill=(255, 246, 214))
    # pendant
    px, py = cx, cy + 0.90 * scale
    d.polygon([(px, py - 0.10 * scale), (px + 0.11 * scale, py + 0.06 * scale), (px, py + 0.26 * scale),
               (px - 0.11 * scale, py + 0.06 * scale)], fill=(240, 205, 110), outline=(160, 112, 36))
    d.ellipse([px - 0.05 * scale, py - 0.02 * scale, px + 0.02 * scale, py + 0.05 * scale], fill=(255, 250, 235))
    # earrings
    for sgn in (-1, 1):
        ex, ey = cx + sgn * scale * 1.18, cy + scale * 0.42
        d.ellipse([ex - 0.09 * scale, ey - 0.09 * scale, ex + 0.09 * scale, ey + 0.09 * scale], outline=gold,
                  width=max(2, int(scale * 0.022)))
        d.ellipse([ex - 0.055 * scale, ey + 0.12 * scale, ex + 0.055 * scale, ey + 0.30 * scale], fill=gold)
        d.ellipse([ex - 0.025 * scale, ey + 0.16 * scale, ex + 0.01 * scale, ey + 0.22 * scale], fill=(255, 246, 215))


def make_shop_bay(tag, variant):
    S = 2
    W, H = 640 * S, 768 * S
    rng = random.Random({"a": 11, "b": 22, "c": 33, "d": 44}[tag])
    palettes = {
        "a": ((255, 243, 222), (255, 214, 166), (255, 168, 92), (186, 66, 30)),
        "b": ((255, 238, 228), (255, 205, 200), (236, 150, 170), (34, 118, 128)),
        "c": ((255, 248, 226), (255, 226, 168), (255, 196, 120), (38, 86, 150)),
        "d": ((255, 240, 214), (255, 204, 150), (240, 128, 78), (128, 34, 66)),
    }
    c0, c1, c2, accent = palettes[tag]
    base = vgrad(W, H, c0, c1)
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.5, H * 0.22, W * 0.7, H * 0.5, (60, 50, 34), 1.0)))
    d = ImageDraw.Draw(base)

    # arch / backdrop panel
    ax0, ax1, ay0, ay1 = int(W * 0.07), int(W * 0.93), int(H * 0.085), int(H * 0.94)
    d.rounded_rectangle([ax0, ay0, ax1, ay1], radius=30 * S, fill=tuple(min(255, int(v * 1.03)) for v in c0),
                        outline=accent, width=4 * S)
    # inner arch tint block
    d.rounded_rectangle([ax0 + 16 * S, ay0 + 16 * S, ax1 - 16 * S, ay1 - 16 * S], radius=22 * S, fill=c1)

    # top white header strip with tiny brand text + two round seals (as in the real bays)
    d.rectangle([ax0 + 16 * S, ay0 + 16 * S, ax1 - 16 * S, ay0 + 16 * S + 64 * S], fill=(252, 248, 240))
    fh = font(PLAYFAIR, 35 * S, "Bold")
    put(base, text_layer("KISNA", fh, (40, 54, 92, 255), tracking=5 * S, pad=4), center=(W * 0.5, ay0 + 44 * S))
    fhs = font(MANROPE, 10 * S, "SemiBold")
    put(base, text_layer("DIAMOND & GOLD JEWELLERY", fhs, (120, 110, 96, 255), tracking=2.2 * S, pad=2),
        center=(W * 0.5, ay0 + 72 * S))
    for sgn in (-1, 1):
        cx = W * 0.5 + sgn * W * 0.30
        d.ellipse([cx - 25 * S, ay0 + 24 * S, cx + 25 * S, ay0 + 74 * S], fill=(255, 240, 212), outline=(214, 180, 120),
                  width=2 * S)
        d.ellipse([cx - 13 * S, ay0 + 36 * S, cx + 13 * S, ay0 + 62 * S], fill=(230, 190, 110))
        d.ellipse([cx - 6 * S, ay0 + 43 * S, cx + 4 * S, ay0 + 53 * S], fill=(255, 248, 228))

    # content area
    cx = W * 0.5
    if tag == "a":
        # festive mandala + necklace display
        mx, my = cx, H * 0.44
        for k in range(16):
            a = k * math.tau / 16
            px, py = mx + math.cos(a) * 118 * S, my + math.sin(a) * 118 * S
            d.ellipse([px - 30 * S, py - 18 * S, px + 30 * S, py + 18 * S], fill=(246, 158, 76) if k % 2 else (214, 74, 40))
        d.ellipse([mx - 100 * S, my - 100 * S, mx + 100 * S, my + 100 * S], fill=(255, 242, 214), outline=(206, 150, 60),
                  width=6 * S)
        d.ellipse([mx - 62 * S, my - 62 * S, mx + 62 * S, my + 62 * S], fill=(32, 110, 130))
        fm = font(PLAYFAIR, 34 * S, "Bold")
        put(base, text_layer("Gift", fm, (255, 244, 220, 255), pad=4), center=(mx, my - 14 * S))
        fms = font(MANROPE, 11 * S, "Bold")
        put(base, text_layer("OF LOVE", fms, (255, 226, 150, 255), tracking=2 * S, pad=2), center=(mx, my + 24 * S))
        jewellery_motif(d, cx, H * 0.645, 122 * S, rng=rng, accent=accent)
        # confetti
        for _ in range(40):
            px, py = rng.uniform(ax0 + 40 * S, ax1 - 40 * S), rng.uniform(H * 0.22, H * 0.90)
            rr = rng.uniform(3, 8) * S
            col = rng.choice([(244, 160, 60), (60, 140, 160), (222, 90, 70), (250, 214, 120)])
            d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=col)
    elif tag == "b":
        # stylised mannequin bust wearing necklace (generic, original illustration)
        d.ellipse([cx - 190 * S, H * 0.16, cx + 190 * S, H * 0.80], fill=(255, 224, 208))
        # hair bun
        d.ellipse([cx - 88 * S, H * 0.185, cx + 88 * S, H * 0.375], fill=(42, 30, 34))
        d.ellipse([cx - 46 * S, H * 0.11, cx + 46 * S, H * 0.205], fill=(42, 30, 34))
        # face
        d.ellipse([cx - 62 * S, H * 0.225, cx + 62 * S, H * 0.40], fill=(236, 192, 166))
        # earrings
        for sgn in (-1, 1):
            ex = cx + sgn * 64 * S
            d.ellipse([ex - 9 * S, H * 0.33, ex + 9 * S, H * 0.36], fill=(214, 160, 58))
            d.polygon([(ex, H * 0.355), (ex + 12 * S, H * 0.39), (ex, H * 0.43), (ex - 12 * S, H * 0.39)],
                      fill=(236, 196, 96))
        # neck + shoulders / saree drape
        d.rectangle([cx - 26 * S, H * 0.38, cx + 26 * S, H * 0.47], fill=(228, 182, 156))
        d.polygon([(cx - 210 * S, H * 0.66), (cx - 60 * S, H * 0.47), (cx + 60 * S, H * 0.47), (cx + 210 * S, H * 0.66)],
                  fill=(30, 122, 134))
        d.polygon([(cx - 70 * S, H * 0.47), (cx + 40 * S, H * 0.47), (cx + 160 * S, H * 0.72), (cx + 80 * S, H * 0.90),
                   (cx - 20 * S, H * 0.62)], fill=(240, 178, 92))
        d.polygon([(cx - 50 * S, H * 0.48), (cx + 26 * S, H * 0.48), (cx + 120 * S, H * 0.70), (cx + 60 * S, H * 0.80),
                   (cx - 8 * S, H * 0.60)], fill=(198, 72, 96))
        # necklace over the drape
        jewellery_motif(d, cx, H * 0.505, 92 * S, rng=rng, accent=accent)
        # sparkle flecks
        for _ in range(26):
            px, py = rng.uniform(ax0 + 50 * S, ax1 - 50 * S), rng.uniform(H * 0.14, H * 0.9)
            rr = rng.uniform(2, 5) * S
            d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(255, 246, 220))
    elif tag == "c":
        # diamond + ring showcase
        d.ellipse([cx - 170 * S, H * 0.30, cx + 170 * S, H * 0.68], fill=(252, 246, 232), outline=(206, 170, 100),
                  width=5 * S)
        # faceted gem
        gx, gy, g = cx, H * 0.49, 84 * S
        d.polygon([(gx - g, gy - g * 0.32), (gx - g * 0.55, gy - g * 0.72), (gx + g * 0.55, gy - g * 0.72),
                   (gx + g, gy - g * 0.32), (gx, gy + g * 0.85)], fill=(140, 200, 224), outline=(52, 96, 128))
        d.line([(gx - g, gy - g * 0.32), (gx + g, gy - g * 0.32)], fill=(240, 250, 255), width=4 * S)
        d.line([(gx - g * 0.55, gy - g * 0.72), (gx - g * 0.34, gy - g * 0.32), (gx, gy + g * 0.85)], fill=(246, 252, 255),
               width=3 * S)
        d.line([(gx + g * 0.55, gy - g * 0.72), (gx + g * 0.34, gy - g * 0.32), (gx, gy + g * 0.85)], fill=(214, 238, 250),
               width=3 * S)
        d.line([(gx - g * 0.34, gy - g * 0.32), (gx + g * 0.34, gy - g * 0.32)], fill=(250, 253, 255), width=3 * S)
        # ring band + halo
        d.arc([cx - 80 * S, H * 0.57, cx + 80 * S, H * 0.80], 0, 180, fill=(214, 168, 66), width=14 * S)
        jewellery_motif(d, cx, H * 0.83, 52 * S, rng=rng, accent=accent)
        for _ in range(22):
            px, py = rng.uniform(ax0 + 50 * S, ax1 - 50 * S), rng.uniform(H * 0.14, H * 0.9)
            rr = rng.uniform(2, 6) * S
            if rng.random() < 0.5:
                d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(255, 255, 255))
            else:
                d.line([(px - rr, py), (px + rr, py)], fill=(255, 250, 230), width=2 * S)
                d.line([(px, py - rr), (px, py + rr)], fill=(255, 250, 230), width=2 * S)
    else:
        # bridal bangles / choker set
        for i, (rx, ry) in enumerate(((150, 90), (120, 74), (90, 58))):
            col = (214, 68, 78) if i == 0 else ((236, 158, 62) if i == 1 else (46, 122, 132))
            yo = H * 0.36 + i * 44 * S
            d.ellipse([cx - rx * S, yo - ry * S * 0.42, cx + rx * S, yo + ry * S * 0.42], outline=col,
                      width=(20 - i * 3) * S)
            for k in range(12):
                a = k * math.tau / 12
                px = cx + math.cos(a) * rx * S
                py = yo + math.sin(a) * ry * S * 0.42
                d.ellipse([px - 5 * S, py - 5 * S, px + 5 * S, py + 5 * S], fill=(250, 222, 140))
        jewellery_motif(d, cx, H * 0.665, 110 * S, rng=rng, accent=accent)
        for _ in range(26):
            px, py = rng.uniform(ax0 + 50 * S, ax1 - 50 * S), rng.uniform(H * 0.14, H * 0.9)
            rr = rng.uniform(2, 5) * S
            d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(255, 240, 200))

    # bottom white footer strip with small text
    d.rectangle([ax0 + 16 * S, ay1 - 58 * S, ax1 - 16 * S, ay1 - 16 * S], fill=(252, 248, 242))
    ff = font(MANROPE, 15 * S, "Bold")
    put(base, text_layer("KISNA DIAMOND & GOLD JEWELLERY", ff, (40, 54, 92, 255), tracking=2.0 * S, pad=3),
        center=(W * 0.5, ay1 - 37 * S))

    # warm bulb reflections + glass streaks
    d = ImageDraw.Draw(base)
    for k in range(6):
        px = ax0 + 40 * S + k * (ax1 - ax0 - 80 * S) / 5
        d.ellipse([px - 10 * S, ay0 + 92 * S, px + 10 * S, ay0 + 112 * S], fill=(255, 248, 224))
    glass = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glass)
    gd.polygon([(W * 0.10, H), (W * 0.34, 0), (W * 0.46, 0), (W * 0.22, H)], fill=(255, 255, 255, 20))
    gd.polygon([(W * 0.55, H), (W * 0.72, 0), (W * 0.77, 0), (W * 0.60, H)], fill=(255, 255, 255, 14))
    base.paste(glass, (0, 0), glass)
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.5, H * 0.05, W * 0.6, H * 0.22, (70, 52, 30), 0.9)))

    img = base.resize((640, 768), Image.LANCZOS)
    save_jpg(img, f"mansion_shop_bay_{tag}.jpg", 92)


def make_lobby():
    """Bright stair lobby seen through the right-hand entrance bay."""
    S = 2
    W, H = 640 * S, 768 * S
    base = vgrad(W, H, (255, 244, 226), (236, 214, 186))
    d = ImageDraw.Draw(base)
    # back wall + stair flight silhouette
    d.rectangle([W * 0.08, H * 0.08, W * 0.92, H * 0.98], fill=(255, 247, 233), outline=(196, 176, 150), width=5 * S)
    for i in range(9):
        y0 = H * 0.92 - i * 46 * S
        d.rectangle([W * 0.34, y0, W * 0.92 - i * 22 * S, y0 + 24 * S], fill=(226, 206, 180))
        d.rectangle([W * 0.34, y0, W * 0.92 - i * 22 * S, y0 + 5 * S], fill=(186, 162, 132))
    # handrail
    d.line([(W * 0.34, H * 0.86), (W * 0.72, H * 0.30)], fill=(60, 48, 40), width=12 * S)
    # posted Club T3 poster on the wall
    px0, py0, px1, py1 = W * 0.13, H * 0.34, W * 0.31, H * 0.74
    d.rectangle([px0, py0, px1, py1], fill=(10, 12, 18), outline=(214, 243, 58), width=5 * S)
    f1 = font(SAIRA_BLACK, 44 * S)
    put(base, text_layer("CLUB", f1, WHITE, pad=4, italic=0.14), center=((px0 + px1) / 2, py0 + 52 * S))
    f2 = font(SAIRA_BLACK, 100 * S)
    put(base, text_layer("T3", f2, VOLT, pad=4, italic=0.18), center=((px0 + px1) / 2, py0 + 150 * S))
    f3 = font(SAIRA_BLACK, 54 * S)
    put(base, text_layer("GYM", f3, VOLT, pad=4, italic=0.14), center=((px0 + px1) / 2, py0 + 228 * S))
    f4 = font(MANROPE, 14 * S, "Bold")
    put(base, text_layer("2ND FLOOR", f4, WHITE, tracking=2.5 * S, pad=3), center=((px0 + px1) / 2, py0 + 280 * S))
    # ceiling lights
    for k in range(4):
        px = W * (0.2 + k * 0.2)
        d.ellipse([px - 22 * S, H * 0.11, px + 22 * S, H * 0.145], fill=(255, 252, 238))
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.5, H * 0.12, W * 0.6, H * 0.35, (60, 54, 40), 0.9)))
    glass = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glass)
    gd.polygon([(W * 0.10, H), (W * 0.32, 0), (W * 0.42, 0), (W * 0.20, H)], fill=(255, 255, 255, 22))
    base.paste(glass, (0, 0), glass)
    img = base.resize((640, 768), Image.LANCZOS)
    save_jpg(img, "mansion_lobby.jpg", 92)


# ══════════════════════════════════════════════════════════════════════════════
# 5. Own-brand hoarding (left adjacent building) + generic neighbour shop signs
# ══════════════════════════════════════════════════════════════════════════════
def make_hoarding():
    S = 2
    W, H = 1600 * S, 600 * S
    base = Image.new("RGB", (W, H), (9, 10, 14))
    base = ImageChops.add(base, radial_glow_layer(W, H, W * 0.24, H * 0.45, W * 0.34, H * 1.0, (24, 30, 44), 1.0))
    d = ImageDraw.Draw(base)
    # diagonal volt + orange shards
    d.polygon([(W * 0.63, 0), (W * 0.72, 0), (W * 0.56, H), (W * 0.47, H)], fill=(206, 243, 58))
    d.polygon([(W * 0.74, 0), (W * 0.775, 0), (W * 0.615, H), (W * 0.58, H)], fill=(249, 115, 22))
    d.polygon([(W * 0.795, 0), (W * 0.81, 0), (W * 0.65, H), (W * 0.635, H)], fill=(240, 240, 240))
    # brand lock-up
    f_club = font(SAIRA_BLACK, 168 * S)
    put(base, text_layer("CLUB", f_club, WHITE, pad=16, italic=0.16), topleft=(int(W * 0.045), int(H * 0.10)),
        glow_radius=0)
    f_t3 = font(SAIRA_BLACK, 250 * S)
    put(base, text_layer("T3", f_t3, VOLT, pad=16, italic=0.2), topleft=(int(W * 0.045), int(H * 0.20)))
    f_gym = font(SAIRA_BLACK, 168 * S)
    put(base, text_layer("GYM", f_gym, VOLT, pad=16, italic=0.16), topleft=(int(W * 0.33), int(H * 0.18)))
    f_tag = font(MANROPE, 42 * S, "Bold")
    put(base, text_layer("TRAIN. TRANSFORM. THRIVE.", f_tag, (246, 250, 255, 255), tracking=5 * S, pad=10),
        topleft=(int(W * 0.05), int(H * 0.66)))
    d.rectangle([int(W * 0.05), int(H * 0.79), int(W * 0.46), int(H * 0.79) + 4 * S], fill=(206, 243, 58))
    f_adr = font(MANROPE, 30 * S, "SemiBold")
    put(base, text_layer("2ND FLOOR · SHREE MANSION · CITY CENTRE, SECTOR 4, BOKARO", f_adr, (214, 220, 232, 255),
                         tracking=1.6 * S, pad=8), topleft=(int(W * 0.05), int(H * 0.84)))
    # right side big T3 mark
    f_big = font(SAIRA_BLACK, 420 * S)
    put(base, text_layer("T3", f_big, (255, 255, 255, 255), pad=20, italic=0.22), center=(W * 0.80, H * 0.50))
    # subtle frame + floodlight sheen
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.2, 0, W * 0.5, H * 0.6, (44, 40, 34), 0.8)))
    d = ImageDraw.Draw(base)
    d.rectangle([0, 0, W - 1, H - 1], outline=(34, 36, 44), width=8 * S)
    img = base.resize((1600, 600), Image.LANCZOS)
    save_jpg(img, "mansion_hoarding_t3.jpg", 92)


def make_shop_signs():
    signs = [
        ("BOKARO BAZAAR", (168, 26, 32), (255, 244, 232), (252, 250, 245)),
        ("CHAT & CHAI", (18, 66, 52), (255, 214, 92), (255, 232, 170)),
        ("SMART MOBILE", (18, 60, 138), (248, 250, 255), (250, 214, 92)),
        ("CITY MEDICALS", (246, 248, 246), (22, 124, 68), (22, 124, 68)),
        ("FAMILY FASHION", (150, 44, 96), (255, 236, 224), (255, 206, 120)),
        ("Sweets & Namkeen", (238, 162, 28), (96, 26, 12), (120, 34, 14)),
    ]
    for i, (name, bg, fg, deco) in enumerate(signs):
        S = 2
        W, H = 1024 * S, 192 * S
        base = Image.new("RGB", (W, H), bg)
        d = ImageDraw.Draw(base)
        d.rectangle([10 * S, 10 * S, W - 10 * S, H - 10 * S], outline=deco, width=5 * S)
        f = font(SAIRA_BLACK if i != 5 else PLAYFAIR, 108 * S if i != 5 else 92 * S,
                 None if i in (0, 2) else ("ExtraBold" if i == 5 else "Bold"))
        tl = text_layer(name, f, fg + (255,), tracking=3 * S, pad=12)
        put(base, tl, center=(W * 0.5, H * 0.5))
        if i == 3:
            d.rectangle([W * 0.045, H * 0.5 - 12 * S, W * 0.045 + 80 * S, H * 0.5 + 12 * S], fill=fg)
            d.rectangle([W * 0.045 + 34 * S, H * 0.5 - 46 * S, W * 0.045 + 46 * S, H * 0.5 + 46 * S], fill=fg)
        # little side dots for a lit-sign feel
        for sgn in (-1, 1):
            cx = W * 0.5 + sgn * W * 0.43
            d.ellipse([cx - 14 * S, H * 0.5 - 14 * S, cx + 14 * S, H * 0.5 + 14 * S], fill=deco)
        img = base.resize((1024, 192), Image.LANCZOS)
        save_jpg(img, f"mansion_shop_sign_{i + 1}.jpg", 92)


# ══════════════════════════════════════════════════════════════════════════════
# 6. Grime / stucco walls, glow sprite, leaf card, number plate
# ══════════════════════════════════════════════════════════════════════════════
def fbm_tile(size, rng, octaves=5):
    """Cheap tiling greyscale noise via random coarse blocks + bicubic upscale."""
    acc = Image.new("F", (size, size), 0.0)
    px = acc.load()
    for o in range(octaves):
        n = 4 * (2 ** o)
        small = Image.new("L", (n, n))
        sp = small.load()
        for y in range(n):
            for x in range(n):
                sp[x, y] = rng.randint(0, 255)
        big = small.resize((size, size), Image.BICUBIC).filter(ImageFilter.GaussianBlur(size / n * 0.35))
        bp = big.load()
        wgt = 0.5 ** (octaves - o)
        for y in range(size):
            for x in range(size):
                px[x, y] += bp[x, y] * wgt
    out = Image.new("L", (size, size))
    op = out.load()
    mx = max(px[x, y] for y in range(0, size, 4) for x in range(0, size, 4)) or 1
    for y in range(size):
        for x in range(size):
            op[x, y] = int(min(255, px[x, y] / (mx * 1.05) * 255))
    return out


def make_stucco(name, base_rgb, rng):
    S = 1024
    rng = random.Random(rng)
    noise = fbm_tile(S, rng, 4)
    np_ = noise.load()
    img = Image.new("RGB", (S, S))
    ip = img.load()
    for y in range(S):
        for x in range(S):
            n = (np_[x, y] / 255.0 - 0.5)
            c = [int(max(0, min(255, base_rgb[i] + n * 26))) for i in range(3)]
            ip[x, y] = tuple(c)
    # vertical rain streaks / grime under ledges
    grime = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grime)
    for _ in range(46):
        x = rng.randint(0, S)
        w = rng.randint(3, 16)
        y0 = rng.choice([0, 0, rng.randint(0, S // 2)])
        y1 = min(S, y0 + rng.randint(120, 520))
        a = rng.randint(16, 42)
        gd.rectangle([x, y0, x + w, y1], fill=(46, 40, 34, a))
    grime = grime.filter(ImageFilter.GaussianBlur(6))
    img.paste(grime, (0, 0), grime)
    # soot patches near bottom
    soot = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(soot)
    for _ in range(14):
        x, y = rng.randint(0, S), rng.randint(int(S * 0.55), S)
        rx, ry = rng.randint(60, 190), rng.randint(30, 90)
        sd.ellipse([x - rx, y - ry, x + rx, y + ry], fill=(40, 36, 30, rng.randint(14, 34)))
    soot = soot.filter(ImageFilter.GaussianBlur(24))
    img.paste(soot, (0, 0), soot)
    # hairline cracks
    d = ImageDraw.Draw(img)
    for _ in range(6):
        x, y = rng.randint(0, S), rng.randint(0, S // 2)
        pts = [(x, y)]
        for _k in range(rng.randint(8, 16)):
            x += rng.randint(-18, 22)
            y += rng.randint(14, 34)
            pts.append((x, y))
        d.line(pts, fill=(96, 88, 76), width=1)
    save_jpg(img, name, 90)


def make_pillar_poster():
    """Navy pillar cladding with a small festive jewellery poster (original illustration)."""
    S = 2
    W, H = 224 * S, 1024 * S
    base = vgrad(W, H, (16, 34, 82), (6, 14, 38))
    d = ImageDraw.Draw(base)
    d.rectangle([3 * S, 3 * S, W - 4 * S, H - 4 * S], outline=(28, 48, 100), width=2 * S)
    put(base, text_layer("KISNA", font(PLAYFAIR, 40 * S, "Bold"), (238, 244, 255, 255), tracking=5 * S, pad=4), center=(W * 0.5, 62 * S))
    for cy2 in (150 * S, 950 * S):
        d.ellipse([W * 0.5 - 28 * S, cy2 - 28 * S, W * 0.5 + 28 * S, cy2 + 28 * S], fill=(250, 244, 230))
        d.ellipse([W * 0.5 - 17 * S, cy2 - 17 * S, W * 0.5 + 17 * S, cy2 + 17 * S], fill=(224, 186, 104))
        d.ellipse([W * 0.5 - 7 * S, cy2 - 7 * S, W * 0.5 + 7 * S, cy2 + 7 * S], fill=(255, 250, 236))
    px0, px1 = 22 * S, W - 22 * S
    py0, py1 = 300 * S, 880 * S
    d.rounded_rectangle([px0, py0, px1, py1], radius=10 * S, fill=(252, 240, 220), outline=(214, 170, 96), width=4 * S)
    put(base, text_layer("KISNA", font(PLAYFAIR, 34 * S, "Bold"), (58, 40, 28, 255), tracking=3 * S, pad=4), center=(W * 0.5, py0 + 44 * S))
    put(base, text_layer("DIAMOND & GOLD", font(MANROPE, 10 * S, "Bold"), (140, 104, 70, 255), tracking=1.6 * S, pad=2), center=(W * 0.5, py0 + 82 * S))
    ax, ay = W * 0.5, py0 + 250 * S
    d.ellipse([ax - 70 * S, ay - 92 * S, ax + 70 * S, ay + 30 * S], fill=(236, 196, 170))
    d.ellipse([ax - 78 * S, ay - 110 * S, ax + 78 * S, ay - 20 * S], fill=(40, 28, 32))
    d.ellipse([ax - 30 * S, ay - 150 * S, ax + 30 * S, ay - 92 * S], fill=(40, 28, 32))
    d.pieslice([ax - 52 * S, ay - 86 * S, ax + 52 * S, ay - 10 * S], 180, 360, fill=(236, 196, 170))
    d.rectangle([ax - 16 * S, ay - 16 * S, ax + 16 * S, ay + 24 * S], fill=(224, 178, 150))
    d.polygon([(ax - 96 * S, ay + 250 * S), (ax - 40 * S, ay + 24 * S), (ax + 40 * S, ay + 24 * S), (ax + 96 * S, ay + 250 * S)], fill=(26, 104, 120))
    d.polygon([(ax - 48 * S, ay + 24 * S), (ax + 16 * S, ay + 24 * S), (ax + 86 * S, ay + 180 * S), (ax + 30 * S, ay + 250 * S), (ax - 10 * S, ay + 120 * S)], fill=(206, 150, 62))
    d.polygon([(ax - 30 * S, ay + 26 * S), (ax + 22 * S, ay + 26 * S), (ax + 60 * S, ay + 160 * S), (ax + 14 * S, ay + 210 * S), (ax - 16 * S, ay + 100 * S)], fill=(168, 44, 74))
    jewellery_motif(d, ax, ay + 100 * S, 74 * S)
    put(base, text_layer("NEW COLLECTION", font(MANROPE, 13 * S, "Bold"), (120, 86, 54, 255), tracking=2 * S, pad=2), center=(W * 0.5, py1 - 34 * S))
    img = base.resize((224, 1024), Image.LANCZOS)
    save_jpg(img, "mansion_pillar_poster.jpg", 92)


def make_glow_soft():
    S = 256
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = img.load()
    for y in range(S):
        for x in range(S):
            dx, dy = (x - S / 2 + 0.5) / (S / 2), (y - S / 2 + 0.5) / (S / 2)
            d = math.sqrt(dx * dx + dy * dy)
            if d < 1:
                v = (1 - d) ** 2.4
                px[x, y] = (255, 255, 255, int(v * 255))
    save_png(img, "mansion_glow_soft.png")


def make_leaf_card():
    rng = random.Random(77)
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # a few twigs
    for _ in range(5):
        x0, y0 = S * 0.5 + rng.uniform(-40, 40), S * 0.95
        x1, y1 = S * 0.5 + rng.uniform(-160, 160), rng.uniform(60, 300)
        d.line([(x0, y0), (x1, y1)], fill=(54, 42, 30, 255), width=4)
    n = 210
    for _ in range(n):
        ang = rng.uniform(0, math.tau)
        rad = (rng.random() ** 0.62) * S * 0.46
        cx, cy = S * 0.5 + math.cos(ang) * rad, S * 0.5 + math.sin(ang) * rad * 0.94
        L = rng.uniform(20, 40)
        Wl = L * rng.uniform(0.34, 0.5)
        rot = rng.uniform(0, math.pi)
        pt = []
        for k in range(12):
            a = k * math.tau / 12
            lx = math.cos(a) * L * 0.5
            ly = math.sin(a) * Wl * 0.5 * (1 - 0.25 * math.cos(a))
            pt.append((cx + lx * math.cos(rot) - ly * math.sin(rot), cy + lx * math.sin(rot) + ly * math.cos(rot)))
        g = rng.randint(0, 40)
        shade = rng.random()
        if shade < 0.55:
            col = (34 + g // 3, 74 + g, 36 + g // 3, 255)
        elif shade < 0.85:
            col = (58 + g // 2, 104 + g, 44 + g // 3, 255)
        else:
            col = (96 + g, 130 + g // 2, 50 + g // 3, 255)
        d.polygon(pt, fill=col)
        # midrib
        d.line([(cx - (L * 0.42) * math.cos(rot), cy - (L * 0.42) * math.sin(rot)),
                (cx + (L * 0.42) * math.cos(rot), cy + (L * 0.42) * math.sin(rot))],
               fill=(min(255, col[0] + 22), min(255, col[1] + 26), min(255, col[2] + 16), 255), width=1)
    save_png(img, "mansion_leaf_card.png")


def make_plate():
    S = 2
    W, H = 320 * S, 80 * S
    base = Image.new("RGB", (W, H), (240, 240, 236))
    d = ImageDraw.Draw(base)
    d.rounded_rectangle([4 * S, 4 * S, W - 4 * S, H - 4 * S], radius=6 * S, outline=(20, 20, 22), width=4 * S)
    f = font(MANROPE, 44 * S, "ExtraBold")
    lab = text_layer("JH 09 CT 0001", f, (18, 18, 22, 255), tracking=2 * S, pad=6)
    fit = min(1.0, (W * 0.84) / lab.size[0])
    if fit < 1.0:
        lab = lab.resize((int(lab.size[0] * fit), int(lab.size[1] * fit)), Image.LANCZOS)
    put(base, lab, center=(W / 2, H / 2))
    save_jpg(base.resize((320, 80), Image.LANCZOS), "mansion_numberplate.jpg", 92)


def _draw_necklace(d, cx, cy, r, S, rng, gold=(204, 152, 50), hi=(252, 228, 148)):
    d.arc([cx - r, cy - r * 0.95, cx + r, cy + r * 0.95], 8, 172, fill=gold, width=6 * S)
    d.arc([cx - r + 5 * S, cy - r * 0.95 + 5 * S, cx + r - 5 * S, cy + r * 0.95 + 5 * S], 14, 166, fill=hi, width=2 * S)
    for k in range(5):
        a = math.radians(28 + k * 31)
        gx, gy = cx + math.cos(a) * r, cy + math.sin(a) * r * 0.90
        col = rng.choice([(186, 40, 48), (32, 124, 92), (250, 236, 190), (204, 152, 50)])
        d.ellipse([gx - 4 * S, gy - 4 * S, gx + 4 * S, gy + 4 * S], fill=col)
    py = cy + r * 0.94
    d.polygon([(cx, py - 6 * S), (cx + 13 * S, py + 10 * S), (cx, py + 34 * S), (cx - 13 * S, py + 10 * S)], fill=gold, outline=hi)
    d.ellipse([cx - 5 * S, py + 10 * S, cx + 5 * S, py + 20 * S], fill=hi)


def _draw_bangles(d, cx, cy, r, S):
    for i, col in enumerate(((186, 40, 48), (204, 152, 50), (32, 124, 92))):
        rx, ry = r * (1 - 0.16 * i), r * 0.42 * (1 - 0.12 * i)
        oy = cy + i * 9 * S
        d.ellipse([cx - rx, oy - ry, cx + rx, oy + ry], outline=col, width=6 * S)
        d.arc([cx - rx + 3 * S, oy - ry + 3 * S, cx + rx - 3 * S, oy + ry - 3 * S], 200, 330, fill=(255, 240, 200), width=2 * S)


def _draw_earrings(d, cx, cy, S):
    for sgn in (-1, 1):
        ex = cx + sgn * 13 * S
        d.ellipse([ex - 5 * S, cy - 16 * S, ex + 5 * S, cy - 4 * S], fill=(226, 180, 78))
        d.polygon([(ex, cy - 4 * S), (ex + 9 * S, cy + 12 * S), (ex, cy + 32 * S), (ex - 9 * S, cy + 12 * S)],
                  fill=(204, 152, 50), outline=(252, 228, 148))
        d.ellipse([ex - 3 * S, cy + 8 * S, ex + 3 * S, cy + 16 * S], fill=(255, 244, 210))


def _draw_bust(d, cx, base_y, h, S):
    """Ivory necklace-display bust (no face; generic shop prop)."""
    w = h * 0.52
    # shadow
    d.ellipse([cx - w * 0.62, base_y - 10 * S, cx + w * 0.62, base_y + 12 * S], fill=(196, 170, 132))
    # torso
    d.pieslice([cx - w * 0.5, base_y - h * 0.52, cx + w * 0.5, base_y + h * 0.52], 180, 360, fill=(244, 236, 220))
    d.rectangle([cx - w * 0.5, base_y - h * 0.52, cx + w * 0.5, base_y - h * 0.02], fill=(244, 236, 220))
    # shoulder shading
    d.pieslice([cx - w * 0.5, base_y - h * 0.52, cx + w * 0.5, base_y + h * 0.52], 200, 265, fill=(255, 250, 238))
    # neck
    d.rectangle([cx - w * 0.14, base_y - h * 0.86, cx + w * 0.14, base_y - h * 0.50], fill=(234, 226, 208))
    d.rectangle([cx + w * 0.04, base_y - h * 0.86, cx + w * 0.14, base_y - h * 0.50], fill=(214, 204, 184))
    # pedestal
    d.rectangle([cx - w * 0.42, base_y - h * 0.04, cx + w * 0.42, base_y], fill=(206, 176, 128))
    _draw_necklace(d, cx, base_y - h * 0.60, w * 0.42, S, random.Random(7), gold=(196, 146, 48))


def make_showroom_bay(tag):
    """Realistic lit jewellery-showroom window interior (replaces the flat pastel poster art)."""
    S = 2
    W, H = 640 * S, 768 * S
    rng = random.Random({"a": 51, "b": 62, "c": 73, "d": 84}[tag])
    base = vgrad(W, H, (255, 244, 220), (224, 192, 148))
    d = ImageDraw.Draw(base)
    ax0, ax1, ay0, ay1 = int(W * 0.05), int(W * 0.95), int(H * 0.075), int(H * 0.95)
    # ceiling band + recessed spots + light cones
    d.rectangle([0, 0, W, ay0], fill=(250, 238, 214))
    d.line([(0, ay0), (W, ay0)], fill=(210, 184, 140), width=3 * S)
    for k in range(5):
        cx = W * (0.12 + 0.19 * k)
        d.ellipse([cx - 11 * S, ay0 - 22 * S, cx + 11 * S, ay0 - 2 * S], fill=(255, 252, 240))
        cone = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        cd = ImageDraw.Draw(cone)
        cd.polygon([(cx - 9 * S, ay0), (cx + 9 * S, ay0), (cx + 125 * S, H * 0.74), (cx - 125 * S, H * 0.74)], fill=(255, 246, 218, 30))
        base.paste(cone, (0, 0), cone)
    d = ImageDraw.Draw(base)
    # back wall
    d.rounded_rectangle([ax0, ay0, ax1, ay1], radius=16 * S, fill=(247, 234, 210), outline=(200, 170, 122), width=3 * S)
    ny0, ny1 = int(H * 0.165), int(H * 0.775)
    niches = [(0.085, 0.325), (0.675, 0.915)]
    for ni, (f0, f1) in enumerate(niches):
        x0, x1 = int(W * f0), int(W * f1)
        d.rounded_rectangle([x0, ny0, x1, ny1], radius=8 * S, fill=(255, 248, 230), outline=(206, 176, 126), width=3 * S)
        # soft inner glow
        base.paste(ImageChops.add(base, radial_glow_layer(W, H, (x0 + x1) / 2, ny0 + 120 * S, (x1 - x0) * 0.55, 340 * S, (40, 34, 22), 0.8)))
        d = ImageDraw.Draw(base)
        # glass shelves with jewellery
        rows = 4
        for r in range(rows):
            sy = ny0 + int((ny1 - ny0) * (r + 0.86) / rows)
            d.line([(x0 + 10 * S, sy + 6 * S), (x1 - 10 * S, sy + 6 * S)], fill=(186, 164, 128), width=3 * S)
            d.line([(x0 + 10 * S, sy), (x1 - 10 * S, sy)], fill=(255, 253, 246), width=3 * S)
            for c in range(5):
                cx = x0 + int((x1 - x0) * (c + 0.5) / 5)
                kind = (r * 3 + c * 5 + ni * 2) % 5
                rr = int((x1 - x0) * 0.070)
                top_y = sy - 6 * S
                if kind == 0:
                    _draw_necklace(d, cx, top_y - rr * 1.20, rr, S, rng)
                elif kind == 1:
                    _draw_bangles(d, cx, top_y - 34 * S, rr, S)
                elif kind == 2:
                    _draw_earrings(d, cx, top_y - 30 * S, S)
                elif kind == 3:
                    d.ellipse([cx - rr * 0.62, top_y - 46 * S, cx + rr * 0.62, top_y - 12 * S], outline=(204, 152, 50), width=5 * S)
                    d.ellipse([cx - 5 * S, top_y - 42 * S, cx + 5 * S, top_y - 30 * S], fill=(160, 214, 236))
                else:
                    d.rounded_rectangle([cx - rr * 0.7, top_y - 30 * S, cx + rr * 0.7, top_y - 16 * S], radius=6 * S,
                                        fill=(206, 156, 56), outline=(252, 228, 148), width=2 * S)
                    d.ellipse([cx - 6 * S, top_y - 26 * S, cx + 6 * S, top_y - 14 * S], fill=(250, 240, 210))
        # frame edge light
        d.rounded_rectangle([x0 + 5 * S, ny0 + 5 * S, x1 - 5 * S, ny1 - 5 * S], radius=6 * S, outline=(255, 250, 236), width=2 * S)
    # centre promo panel (deep maroon + gold, diamond or necklace artwork)
    px0, px1 = int(W * 0.375), int(W * 0.625)
    d.rounded_rectangle([px0, ny0, px1, ny1], radius=8 * S, fill=(92, 20, 34), outline=(206, 160, 72), width=4 * S)
    d.rounded_rectangle([px0 + 8 * S, ny0 + 8 * S, px1 - 8 * S, ny1 - 8 * S], radius=6 * S, outline=(150, 110, 52), width=2 * S)
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, (px0 + px1) / 2, ny0 + 250 * S, (px1 - px0) * 0.5, 320 * S, (84, 44, 22), 0.9)))
    d = ImageDraw.Draw(base)
    cx = (px0 + px1) // 2
    if tag in ("a", "c"):
        # faceted diamond on a gold halo
        gy, g = ny0 + int(H * 0.20), 62 * S
        d.ellipse([cx - g * 1.45, gy - g * 1.45, cx + g * 1.45, gy + g * 1.45], outline=(196, 150, 66), width=4 * S)
        d.ellipse([cx - g * 1.20, gy - g * 1.20, cx + g * 1.20, gy + g * 1.20], fill=(252, 244, 226))
        d.polygon([(cx - g, gy - g * 0.32), (cx - g * 0.55, gy - g * 0.72), (cx + g * 0.55, gy - g * 0.72),
                   (cx + g, gy - g * 0.32), (cx, gy + g * 0.85)], fill=(150, 206, 228), outline=(46, 92, 124))
        d.line([(cx - g, gy - g * 0.32), (cx + g, gy - g * 0.32)], fill=(244, 252, 255), width=4 * S)
        d.line([(cx - g * 0.55, gy - g * 0.72), (cx - g * 0.34, gy - g * 0.32), (cx, gy + g * 0.85)], fill=(246, 252, 255), width=3 * S)
        d.line([(cx + g * 0.55, gy - g * 0.72), (cx + g * 0.34, gy - g * 0.32), (cx, gy + g * 0.85)], fill=(210, 236, 250), width=3 * S)
        d.line([(cx - g * 0.34, gy - g * 0.32), (cx + g * 0.34, gy - g * 0.32)], fill=(250, 253, 255), width=3 * S)
    else:
        _draw_necklace(d, cx, ny0 + 170 * S, 62 * S, S, rng, gold=(214, 168, 78), hi=(255, 240, 190))
        _draw_bangles(d, cx, ny0 + 380 * S, 54 * S, S)
    fk = font(PLAYFAIR, 50 * S, "Black")
    put(base, text_layer("KISNA", fk, (252, 238, 208, 255), tracking=4 * S, pad=6), center=(cx, ny0 + (ny1 - ny0) * 0.70))
    fks = font(MANROPE, 10 * S, "SemiBold")
    put(base, text_layer("DIAMOND & GOLD JEWELLERY", fks, (226, 190, 120, 255), tracking=1.6 * S, pad=2), center=(cx, ny0 + (ny1 - ny0) * 0.70 + 44 * S))
    # display busts on the counter either side of the promo panel
    _draw_bust(d, int(W * 0.345), ny1 + 28 * S, 190 * S, S)
    _draw_bust(d, int(W * 0.655), ny1 + 28 * S, 190 * S, S)
    # glass counter band
    cy0 = int(H * 0.800)
    d.rectangle([ax0, cy0, ax1, cy0 + 26 * S], fill=(255, 250, 238))
    d.line([(ax0, cy0 + 26 * S), (ax1, cy0 + 26 * S)], fill=(196, 172, 134), width=3 * S)
    d.rectangle([ax0, cy0 + 26 * S, ax1, ay1 - 4 * S], fill=(242, 226, 198))
    for k in range(1, 5):
        sx = ax0 + (ax1 - ax0) * k / 5
        d.line([(sx, cy0 + 26 * S), (sx, ay1 - 4 * S)], fill=(220, 198, 162), width=3 * S)
    fl = font(PLAYFAIR, 26 * S, "Bold")
    put(base, text_layer("KISNA", fl, (150, 108, 48, 255), tracking=6 * S, pad=3), center=(W * 0.5, cy0 + 70 * S))
    # sparkles + warm top light + soft vignette
    d = ImageDraw.Draw(base)
    for _ in range(54):
        px, py = rng.uniform(ax0 + 20 * S, ax1 - 20 * S), rng.uniform(ay0 + 20 * S, H * 0.86)
        rr = rng.uniform(1.5, 4.5) * S
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(255, 250, 236))
    base = ImageChops.add(base, radial_glow_layer(W, H, W * 0.5, -H * 0.04, W * 0.75, H * 0.40, (64, 54, 38), 1.0))
    vig = Image.new("L", (W, H), 0)
    vd = ImageDraw.Draw(vig)
    vd.ellipse([-W * 0.28, -H * 0.22, W * 1.28, H * 1.18], fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(120))
    dark = Image.new("RGB", (W, H), (150, 120, 86))
    base = Image.composite(base, Image.blend(base, dark, 0.55), vig)
    img = base.resize((640, 768), Image.LANCZOS)
    save_jpg(img, f"mansion_shop_bay_{tag}.jpg", 92)


def make_showroom_bay_v2(tag):
    """Four DISTINCT lit jewellery-showroom window scenes (warm, toned-down, deep interiors)."""
    S = 2
    W, H = 640 * S, 768 * S
    rng = random.Random({"a": 151, "b": 262, "c": 373, "d": 484}[tag])
    walls = {"a": (206, 180, 142), "b": (214, 178, 138), "c": (196, 170, 134), "d": (184, 192, 160)}
    wall = walls[tag]
    base = vgrad(W, H, tuple(min(255, c + 22) for c in wall), tuple(int(c * 0.84) for c in wall))
    d = ImageDraw.Draw(base)
    ceil_y = int(H * 0.085)
    d.rectangle([0, 0, W, ceil_y], fill=(196, 176, 146))
    d.line([(0, ceil_y), (W, ceil_y)], fill=(132, 106, 76), width=3 * S)
    for k in range(6):
        cx = W * (0.08 + 0.168 * k)
        d.ellipse([cx - 9 * S, ceil_y - 18 * S, cx + 9 * S, ceil_y - 2 * S], fill=(255, 242, 214))
    ax0, ax1, ay0, ay1 = int(W * 0.035), int(W * 0.965), int(H * 0.10), int(H * 0.94)

    def niche(x0f, x1f, y0f, y1f, rows, cols, gold=(200, 152, 62), tone=(238, 222, 194)):
        x0, x1 = int(W * x0f), int(W * x1f)
        y0, y1 = int(H * y0f), int(H * y1f)
        d.rounded_rectangle([x0, y0, x1, y1], radius=8 * S, fill=tone, outline=(150, 116, 72), width=4 * S)
        base.paste(ImageChops.add(base, radial_glow_layer(W, H, (x0 + x1) / 2, y0 + 70 * S, (x1 - x0) * 0.60, (y1 - y0) * 0.50,
                                                         (34, 28, 16), 0.9)))
        dd = ImageDraw.Draw(base)
        for r in range(rows):
            sy = y0 + int((y1 - y0) * (r + 0.84) / rows)
            dd.rectangle([x0 + 8 * S, sy - 10 * S, x1 - 8 * S, sy], fill=(182, 158, 120))
            dd.line([(x0 + 8 * S, sy - 10 * S), (x1 - 8 * S, sy - 10 * S)], fill=(250, 236, 208), width=3 * S)
            for c in range(cols):
                cx = x0 + int((x1 - x0) * (c + 0.5) / cols)
                rr = int((x1 - x0) / cols * 0.34)
                kind = (r * 3 + c * 5 + rows) % 5
                top_y = sy - 12 * S
                if kind == 0:
                    _draw_necklace(dd, cx, top_y - rr * 1.15, rr, S, rng, gold=gold, hi=(252, 232, 168))
                elif kind == 1:
                    _draw_bangles(dd, cx, top_y - 36 * S, rr, S)
                elif kind == 2:
                    _draw_earrings(dd, cx, top_y - 30 * S, S)
                elif kind == 3:
                    dd.ellipse([cx - rr * 0.60, top_y - 44 * S, cx + rr * 0.60, top_y - 12 * S], outline=gold, width=5 * S)
                    dd.ellipse([cx - 5 * S, top_y - 40 * S, cx + 5 * S, top_y - 29 * S], fill=(150, 206, 230))
                else:
                    dd.rounded_rectangle([cx - rr * 0.72, top_y - 30 * S, cx + rr * 0.72, top_y - 15 * S], radius=6 * S,
                                         fill=gold, outline=(252, 228, 148), width=2 * S)
                    dd.ellipse([cx - 6 * S, top_y - 26 * S, cx + 6 * S, top_y - 14 * S], fill=(250, 238, 206))
        dd.rounded_rectangle([x0 + 4 * S, y0 + 4 * S, x1 - 4 * S, y1 - 4 * S], radius=6 * S, outline=(252, 236, 204), width=2 * S)

    if tag == "a":
        # two slim jewellery niches + refined festive gifting card in the centre
        niche(0.055, 0.295, 0.135, 0.80, 4, 3)
        niche(0.705, 0.945, 0.135, 0.80, 4, 3)
        px0, px1, py0, py1 = W * 0.335, W * 0.665, H * 0.135, H * 0.80
        d.rounded_rectangle([px0, py0, px1, py1], radius=12 * S, fill=(232, 214, 182), outline=(150, 112, 62), width=4 * S)
        d.rounded_rectangle([px0 + 14 * S, py0 + 14 * S, px1 - 14 * S, py1 - 14 * S], radius=8 * S, outline=(186, 146, 82), width=2 * S)
        pcx = (px0 + px1) / 2
        # soft arch
        d.pieslice([pcx - 190 * S, py0 + 40 * S, pcx + 190 * S, py0 + 420 * S], 180, 360, fill=(212, 180, 128))
        d.rectangle([pcx - 190 * S, py0 + 230 * S, pcx + 190 * S, py0 + 430 * S], fill=(212, 180, 128))
        d.pieslice([pcx - 164 * S, py0 + 66 * S, pcx + 164 * S, py0 + 394 * S], 180, 360, fill=(244, 230, 204))
        d.rectangle([pcx - 164 * S, py0 + 230 * S, pcx + 164 * S, py0 + 404 * S], fill=(244, 230, 204))
        # sparkles inside arch
        rng_a = random.Random(77)
        for _ in range(18):
            sx = rng_a.uniform(pcx - 140 * S, pcx + 140 * S)
            sy = rng_a.uniform(py0 + 110 * S, py0 + 380 * S)
            sr = rng_a.uniform(3, 8) * S
            d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(250, 226, 168))
        # gift card + ribbon (clean vector icon)
        gx, gy, gw, gh = pcx, py0 + 255 * S, 170 * S, 118 * S
        d.rounded_rectangle([gx - gw / 2, gy - gh / 2, gx + gw / 2, gy + gh / 2], radius=8 * S, fill=(124, 38, 44),
                            outline=(212, 164, 86), width=4 * S)
        d.rectangle([gx - gw / 2, gy - 14 * S, gx + gw / 2, gy + 14 * S], fill=(226, 182, 92))
        d.rectangle([gx - 13 * S, gy - gh / 2, gx + 13 * S, gy + gh / 2], fill=(226, 182, 92))
        d.ellipse([gx - 56 * S, gy - gh / 2 - 30 * S, gx - 4 * S, gy - gh / 2 + 22 * S], outline=(226, 182, 92), width=9 * S)
        d.ellipse([gx + 4 * S, gy - gh / 2 - 30 * S, gx + 56 * S, gy - gh / 2 + 22 * S], outline=(226, 182, 92), width=9 * S)
        put(base, text_layer("GIFTING", font(PLAYFAIR, 46 * S, "Bold"), (112, 34, 40, 255), pad=4, tracking=2 * S),
            center=(pcx, py0 + 470 * S))
        put(base, text_layer("FESTIVE COLLECTION", font(MANROPE, 13 * S, "Bold"), (112, 70, 34, 255), tracking=2.4 * S, pad=2),
            center=(pcx, py0 + 520 * S))
        jewellery_motif(d, pcx, py0 + 660 * S, 70 * S, rng=rng, accent=(24, 98, 116))
    elif tag == "b":
        # bridal editorial poster: elegant mannequin bust with layered gold necklace in a mandala arch
        px0, px1, py0, py1 = int(W * 0.055), int(W * 0.455), int(H * 0.135), int(H * 0.80)
        d.rectangle([px0, py0, px1, py1], fill=(88, 24, 34), outline=(150, 96, 52), width=4 * S)
        base.paste(ImageChops.add(base, radial_glow_layer(W, H, (px0 + px1) / 2, py0 + 230 * S, (px1 - px0) * 0.62, 320 * S,
                                                         (60, 40, 20), 0.95)))
        d = ImageDraw.Draw(base)
        hx, hy = (px0 + px1) // 2, py0 + 262 * S
        # gold mandala rings behind the bust
        for rr, ww, col in ((214, 4, (208, 164, 96)), (180, 3, (166, 124, 68)), (148, 2, (232, 198, 130))):
            d.ellipse([hx - rr * S, hy - rr * S, hx + rr * S, hy + rr * S], outline=col, width=ww * S)
        for k in range(24):
            a = k * math.tau / 24
            d.ellipse([hx + math.cos(a) * 214 * S - 7 * S, hy + math.sin(a) * 214 * S - 7 * S,
                       hx + math.cos(a) * 214 * S + 7 * S, hy + math.sin(a) * 214 * S + 7 * S], fill=(224, 184, 112))
        # warm cream arch panel
        d.pieslice([hx - 150 * S, hy - 140 * S, hx + 150 * S, hy + 160 * S], 180, 360, fill=(214, 180, 146))
        d.rectangle([hx - 150 * S, hy + 10 * S, hx + 150 * S, py1 - 120 * S], fill=(206, 170, 136))
        # mannequin bust silhouette (no face) - warm ivory form with soft shading band
        d.polygon([(hx - 44 * S, hy - 40 * S), (hx + 44 * S, hy - 40 * S), (hx + 34 * S, hy + 30 * S), (hx - 34 * S, hy + 30 * S)],
                  fill=(226, 196, 162))
        d.ellipse([hx - 46 * S, hy - 128 * S, hx + 46 * S, hy - 20 * S], fill=(232, 204, 172))
        d.polygon([(hx - 34 * S, hy + 20 * S), (hx - 118 * S, hy + 86 * S), (hx - 146 * S, py1 - 130 * S),
                   (hx + 146 * S, py1 - 130 * S), (hx + 118 * S, hy + 86 * S), (hx + 34 * S, hy + 20 * S)], fill=(224, 194, 160))
        d.polygon([(hx - 146 * S, py1 - 130 * S), (hx - 130 * S, py1 - 106 * S), (hx + 130 * S, py1 - 106 * S),
                   (hx + 146 * S, py1 - 130 * S)], fill=(168, 60, 58))
        # layered gold necklaces on the bust
        for rr, yy, ww in ((92, 74, 11), (112, 96, 9), (134, 120, 7)):
            d.arc([hx - rr * S, hy + yy * S - rr * S * 0.55, hx + rr * S, hy + yy * S + rr * S * 0.85], 16, 164,
                  fill=(206, 154, 62), width=ww * S)
            d.arc([hx - rr * S, hy + yy * S - rr * S * 0.55, hx + rr * S, hy + yy * S + rr * S * 0.85], 16, 164,
                  fill=(250, 226, 164), width=2 * S)
        for k in range(13):
            a = math.radians(22 + k * 11.3)
            px = hx + math.cos(a) * 112 * S
            py = hy + 96 * S + math.sin(a) * 112 * S * 0.82
            d.ellipse([px - 6 * S, py - 6 * S, px + 6 * S, py + 6 * S], fill=(250, 232, 176))
        # pendant + jhumka earrings + maang tikka
        d.polygon([(hx, hy + 176 * S), (hx + 13 * S, hy + 196 * S), (hx, hy + 224 * S), (hx - 13 * S, hy + 196 * S)],
                  fill=(246, 212, 122), outline=(170, 122, 42))
        for sgn in (-1, 1):
            ex = hx + sgn * 48 * S
            d.ellipse([ex - 9 * S, hy - 52 * S, ex + 9 * S, hy - 28 * S], fill=(236, 192, 96))
            d.polygon([(ex - 13 * S, hy - 26 * S), (ex + 13 * S, hy - 26 * S), (ex, hy + 4 * S)], fill=(238, 194, 98))
            for b in range(3):
                d.ellipse([ex - 12 * S + b * 10 * S, hy + 2 * S, ex - 4 * S + b * 10 * S, hy + 10 * S], fill=(248, 216, 128))
        d.line([(hx, hy - 128 * S), (hx, hy - 62 * S)], fill=(224, 180, 92), width=4 * S)
        d.ellipse([hx - 9 * S, hy - 64 * S, hx + 9 * S, hy - 46 * S], fill=(246, 210, 120))
        # header band
        d.rectangle([px0, py0, px1, py0 + 98 * S], fill=(74, 18, 28))
        put(base, text_layer("THE BRIDAL EDIT", font(SAIRA_BLACK, 40 * S), (250, 226, 164, 255), tracking=1.2 * S, pad=6),
            center=((px0 + px1) / 2, py0 + 38 * S))
        put(base, text_layer("BRIDAL & FESTIVE GOLD", font(MANROPE, 11 * S, "SemiBold"), (236, 196, 140, 255), tracking=2.0 * S, pad=2),
            center=((px0 + px1) / 2, py0 + 76 * S))
        niche(0.505, 0.945, 0.135, 0.80, 4, 5)
    elif tag == "c":
        # wide niche left + tall deep-navy vertical banner right (like the real entrance bay)
        niche(0.055, 0.560, 0.135, 0.80, 4, 5)
        bx0, bx1, by0, by1 = int(W * 0.605), int(W * 0.945), int(H * 0.135), int(H * 0.80)
        d.rounded_rectangle([bx0, by0, bx1, by1], radius=8 * S, fill=(14, 26, 62), outline=(176, 134, 66), width=5 * S)
        d.rounded_rectangle([bx0 + 12 * S, by0 + 12 * S, bx1 - 12 * S, by1 - 12 * S], radius=5 * S, outline=(96, 116, 170), width=2 * S)
        for k, ch in enumerate("KISNA"):
            put(base, text_layer(ch, font(PLAYFAIR, 74 * S, "Bold"), (250, 244, 228, 255), pad=4),
                center=((bx0 + bx1) / 2, by0 + (60 + k * 88) * S))
        # mannequin bust on the counter in front of the banner
        _draw_bust(d, int(W * 0.775), int(H * 0.80) + 14 * S, 150 * S, S)
        _draw_necklace(d, int(W * 0.775), int(H * 0.80) - 76 * S, 30 * S, S, rng, gold=(226, 176, 74), hi=(255, 236, 170))
    else:
        # diamond / everyday-gold showcase: mint-accent wall, big necklace bust in arch + 3 stacked mini posters
        d.rectangle([ax0, ay0, ax1, ay1], fill=(170, 182, 150), outline=(110, 120, 96), width=4 * S)
        d.rounded_rectangle([int(W * 0.075), int(H * 0.135), int(W * 0.585), int(H * 0.80)], radius=150 * S, fill=(226, 218, 190),
                            outline=(164, 136, 86), width=5 * S)
        base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.33, H * 0.34, W * 0.22, 260 * S, (40, 34, 18), 1.0)))
        d = ImageDraw.Draw(base)
        _draw_bust(d, int(W * 0.33), int(H * 0.72), 330 * S, S)
        for k, (rr, yy, ww) in enumerate(((118, 0.455, 9), (136, 0.505, 8), (156, 0.560, 7))):
            d.arc([W * 0.33 - rr * S, H * yy - rr * S * 0.55, W * 0.33 + rr * S, H * yy + rr * S * 1.25], 15, 165,
                  fill=(206, 156, 62), width=ww * S)
            d.arc([W * 0.33 - rr * S, H * yy - rr * S * 0.55, W * 0.33 + rr * S, H * yy + rr * S * 1.25], 15, 165,
                  fill=(252, 230, 164), width=2 * S)
        for k in range(13):
            a = math.radians(20 + k * 11.8)
            gx, gy = W * 0.33 + math.cos(a) * 140 * S, H * 0.505 + math.sin(a) * 140 * S * 0.90 + 30 * S
            d.polygon([(gx, gy - 10 * S), (gx + 11 * S, gy), (gx, gy + 16 * S), (gx - 11 * S, gy)], fill=(142, 198, 222) if k % 3 == 0 else (250, 236, 190))
            d.ellipse([gx - 4 * S, gy - 4 * S, gx + 4 * S, gy + 4 * S], fill=(252, 244, 220))
        # 3 stacked accent panels on the right
        panels = [(0.640, 0.930, 0.150, 0.340, (250, 236, 208)), (0.640, 0.930, 0.370, 0.560, (24, 96, 100)),
                  (0.640, 0.930, 0.590, 0.780, (244, 222, 190))]
        for k, (f0, f1, g0, g1, col) in enumerate(panels):
            x0, x1, y0, y1 = int(W * f0), int(W * f1), int(H * g0), int(H * g1)
            d.rounded_rectangle([x0, y0, x1, y1], radius=8 * S, fill=col, outline=(150, 116, 72), width=3 * S)
            pcx = (x0 + x1) // 2
            if k == 0:
                _draw_necklace(d, pcx, y0 + int((y1 - y0) * 0.34), int((x1 - x0) * 0.30), S, rng)
                put(base, text_layer("SOLITAIRES", font(MANROPE, 15 * S, "Bold"), (112, 74, 30, 255), tracking=3 * S, pad=2),
                    center=(pcx, y1 - 26 * S))
            elif k == 1:
                _draw_bangles(d, pcx, y0 + int((y1 - y0) * 0.48), int((x1 - x0) * 0.32), S)
                put(base, text_layer("EVERYDAY GOLD", font(MANROPE, 15 * S, "Bold"), (252, 232, 180, 255), tracking=3 * S, pad=2),
                    center=(pcx, y1 - 26 * S))
            else:
                _draw_earrings(d, pcx - 28 * S, y0 + int((y1 - y0) * 0.42), S)
                _draw_earrings(d, pcx + 30 * S, y0 + int((y1 - y0) * 0.42), S)
                put(base, text_layer("GIFTING", font(MANROPE, 15 * S, "Bold"), (112, 74, 30, 255), tracking=3 * S, pad=2),
                    center=(pcx, y1 - 26 * S))

    # glass counter band along the bottom of every bay
    cy0 = int(H * 0.795)
    d.rectangle([ax0, cy0, ax1, cy0 + 22 * S], fill=(246, 232, 204))
    d.line([(ax0, cy0 + 22 * S), (ax1, cy0 + 22 * S)], fill=(150, 124, 90), width=3 * S)
    d.rectangle([ax0, cy0 + 22 * S, ax1, ay1 - 4 * S], fill=(168, 136, 98))
    for k in range(1, 6):
        sx = ax0 + (ax1 - ax0) * k / 6
        d.line([(sx, cy0 + 22 * S), (sx, ay1 - 4 * S)], fill=(136, 106, 76), width=3 * S)
    d.rectangle([ax0, cy0 + 22 * S, ax1, cy0 + 60 * S], fill=(190, 160, 120))
    # sparkles + warm light spill + soft vignette (keeps the texture from clipping to white)
    for _ in range(46):
        px, py = rng.uniform(ax0 + 20 * S, ax1 - 20 * S), rng.uniform(ay0 + 20 * S, H * 0.86)
        rr = rng.uniform(1.5, 4.0) * S
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(255, 246, 224))
    base = ImageChops.add(base, radial_glow_layer(W, H, W * 0.5, -H * 0.05, W * 0.75, H * 0.42, (44, 38, 26), 1.0))
    vig = Image.new("L", (W, H), 0)
    vd = ImageDraw.Draw(vig)
    vd.ellipse([-W * 0.30, -H * 0.25, W * 1.30, H * 1.20], fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(120))
    dark = Image.new("RGB", (W, H), (122, 94, 64))
    base = Image.composite(base, Image.blend(base, dark, 0.62), vig)
    img = base.resize((640, 768), Image.LANCZOS)
    save_jpg(img, f"mansion_shop_bay_{tag}.jpg", 92)


def make_left_poster():
    """Left neighbour's tall festive-jewellery hoarding (original stylised illustration, no real person/brand)."""
    W, H = 960, 1280
    base = vgrad(W, H, (15, 58, 54), (5, 22, 24))
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.30, H * 0.20, W * 0.55, H * 0.42, (26, 24, 14), 0.9)))
    base.paste(ImageChops.add(base, radial_glow_layer(W, H, W * 0.50, H * 0.40, W * 0.50, H * 0.38, (10, 26, 30), 0.9)))
    d = ImageDraw.Draw(base)

    # gold double frame
    d.rectangle([26, 26, W - 27, H - 27], outline=(196, 154, 82), width=6)
    d.rectangle([44, 44, W - 45, H - 45], outline=(122, 92, 48), width=2)

    # ornamental mandala halo behind the figure
    cx, cy = W // 2, 455
    for rr, ww, col in ((300, 5, (176, 134, 70)), (262, 3, (212, 172, 100)), (224, 2, (150, 112, 58))):
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=col, width=ww)
    for k in range(36):
        a = k * math.tau / 36
        px, py = cx + math.cos(a) * 300, cy + math.sin(a) * 300
        d.ellipse([px - 7, py - 7, px + 7, py + 7], fill=(222, 182, 108) if k % 2 else (152, 112, 58))
        if k % 3 == 0:
            px2, py2 = cx + math.cos(a) * 334, cy + math.sin(a) * 334
            d.ellipse([px2 - 12, py2 - 12, px2 + 12, py2 + 12], fill=(52, 122, 114), outline=(204, 164, 96), width=2)
    # arch
    d.pieslice([cx - 250, cy - 300, cx + 250, cy + 200], 180, 360, fill=(18, 72, 66), outline=(196, 154, 82), width=5)
    d.rectangle([cx - 250, cy - 50, cx + 250, H - 150], fill=(14, 62, 58))

    # stylised saree-clad bust (elegant flat illustration, face kept as a soft un-featured oval)
    # torso / saree drape
    d.polygon([(cx - 250, H - 210), (cx - 168, 640), (cx - 62, 560), (cx + 62, 560), (cx + 168, 640), (cx + 250, H - 210)],
              fill=(14, 88, 92))
    # inner blouse (gold)
    d.polygon([(cx - 118, 660), (cx - 62, 560), (cx + 62, 560), (cx + 118, 660), (cx + 70, 760), (cx - 70, 760)],
              fill=(182, 126, 54))
    # pallu over left shoulder (deep crimson with gold border)
    d.polygon([(cx - 62, 560), (cx - 170, 646), (cx - 262, H - 210), (cx - 150, H - 210), (cx - 74, 760), (cx - 40, 640)],
              fill=(128, 34, 42))
    d.line([(cx - 70, 576), (cx - 252, H - 230)], fill=(232, 190, 106), width=10)
    d.line([(cx - 38, 700), (cx - 150, H - 230)], fill=(214, 170, 92), width=6)
    # saree pleats + zari border
    for k in range(7):
        x0 = cx + 40 + k * 30
        d.line([(x0, 760 + k * 14), (x0 + 26 + k * 10, H - 220)], fill=(9, 62, 68), width=5)
    d.line([(cx + 150, H - 232), (cx + 250, H - 232)], fill=(228, 186, 104), width=12)
    d.line([(cx - 252, H - 236), (cx + 252, H - 236)], fill=(228, 186, 104), width=5)
    for k in range(16):
        px = cx - 240 + k * 32
        d.ellipse([px - 5, H - 250, px + 5, H - 240], fill=(250, 224, 160))

    # neck
    d.rectangle([cx - 46, 468, cx + 46, 586], fill=(156, 100, 66))
    d.rectangle([cx - 46, 468, cx + 46, 506], fill=(132, 82, 54))
    # head (soft oval, three-quarter shading)
    d.ellipse([cx - 104, 232, cx + 104, 506], fill=(176, 116, 78))
    d.ellipse([cx - 104, 232, cx + 46, 506], fill=(190, 128, 86))
    # hair: side-parted bun
    d.pieslice([cx - 112, 208, cx + 112, 416], 180, 360, fill=(28, 22, 24))
    d.polygon([(cx - 112, 310), (cx - 132, 480), (cx - 82, 520), (cx - 88, 380), (cx - 92, 300)], fill=(28, 22, 24))
    d.ellipse([cx + 68, 240, cx + 170, 350], fill=(28, 22, 24))
    d.ellipse([cx + 84, 258, cx + 154, 328], fill=(38, 30, 32))
    # hairline parting + maang tikka
    d.line([(cx + 6, 214), (cx - 10, 300)], fill=(150, 44, 44), width=5)
    d.line([(cx + 4, 214), (cx - 10, 300)], fill=(238, 198, 112), width=2)
    d.ellipse([cx - 16, 296, cx + 4, 316], fill=(246, 210, 124))
    d.polygon([(cx - 6, 312), (cx + 4, 332), (cx - 6, 352), (cx - 16, 332)], fill=(240, 200, 112))
    # soft glowing cheeks / eye hints (stylised, minimal)
    d.ellipse([cx - 72, 344, cx - 34, 362], fill=(146, 88, 58))
    d.ellipse([cx + 24, 344, cx + 62, 362], fill=(146, 88, 58))
    d.arc([cx - 76, 356, cx - 36, 376], 200, 340, fill=(58, 34, 24), width=5)
    d.arc([cx + 26, 356, cx + 66, 376], 200, 340, fill=(58, 34, 24), width=5)
    d.arc([cx - 20, 424, cx + 20, 442], 20, 160, fill=(118, 46, 44), width=4)
    d.ellipse([cx - 4, 486, cx + 4, 496], fill=(246, 208, 120))

    # jhumka earrings
    for sgn in (-1, 1):
        ex = cx + sgn * 88
        d.ellipse([ex - 13, 420, ex + 13, 446], fill=(208, 158, 70), outline=(250, 226, 160), width=2)
        d.pieslice([ex - 28, 446, ex + 28, 486], 0, 180, fill=(208, 158, 70))
        for b in range(5):
            bx = ex - 24 + b * 12
            d.ellipse([bx - 4, 478, bx + 4, 490], fill=(246, 214, 128))

    # layered gold necklaces
    for rr, yy, ww in ((96, 590, 13), (120, 610, 11), (146, 632, 9)):
        d.arc([cx - rr, yy - rr * 0.58, cx + rr, yy + rr * 0.62], 14, 166, fill=(204, 152, 62), width=ww)
        d.arc([cx - rr, yy - rr * 0.58, cx + rr, yy + rr * 0.62], 14, 166, fill=(252, 230, 168), width=2)
    for k in range(19):
        a = math.radians(16 + k * 8.2)
        px, py = cx + math.cos(a) * 120, 610 + math.sin(a) * 120 * 0.62
        d.ellipse([px - 7, py - 7, px + 7, py + 7], fill=(250, 230, 172))
    px, py = cx, 610 + 120 * 0.62 + 12
    d.polygon([(px, py), (px + 20, py + 30), (px, py + 68), (px - 20, py + 30)], fill=(244, 210, 120), outline=(160, 114, 42))
    d.ellipse([px - 7, py + 24, px + 7, py + 40], fill=(140, 206, 232))
    # choker
    d.arc([cx - 62, 520, cx + 62, 596], 12, 168, fill=(228, 180, 88), width=16)
    for k in range(11):
        a = math.radians(20 + k * 14)
        px, py = cx + math.cos(a) * 62, 556 + math.sin(a) * 62 * 0.5
        d.ellipse([px - 5, py - 5, px + 5, py + 5], fill=(255, 238, 186))

    # festive bokeh + marigold strings at the sides
    rng = random.Random(31)
    for side in (-1, 1):
        for k in range(16):
            px = cx + side * (286 + k * 6) + rng.uniform(-8, 8)
            py = 90 + k * 68 + rng.uniform(-10, 10)
            rr = rng.uniform(7, 13)
            d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(236, 150, 54) if k % 3 else (250, 206, 110))
    for _ in range(42):
        px, py = rng.uniform(60, W - 60), rng.uniform(70, H - 250)
        rr = rng.uniform(2, 6)
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=rng.choice([(250, 222, 150), (230, 176, 92), (255, 240, 200)]))

    # headline strip
    d.rectangle([44, 968, W - 45, 1076], fill=(7, 30, 32))
    d.line([(44, 968), (W - 45, 968)], fill=(196, 154, 82), width=3)
    d.line([(44, 1076), (W - 45, 1076)], fill=(196, 154, 82), width=3)
    put(base, text_layer("FESTIVE COLLECTION", font(PLAYFAIR, 62, "Bold"), (252, 238, 204, 255), tracking=2.2, pad=6),
        center=(W * 0.5, 1006), glow_radius=8, glow_tint=(120, 86, 40), glow_strength=0.6)
    put(base, text_layer("GOLD  \u00b7  DIAMONDS  \u00b7  SILVER", font(MANROPE, 23, "Bold"), (226, 190, 126, 255), tracking=3.4, pad=4),
        center=(W * 0.5, 1054))

    # aged print: dust streaks + corner vignette
    fade = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fade)
    for _ in range(90):
        x0 = rng.uniform(0, W)
        w0 = rng.uniform(3, 26)
        fd.rectangle([x0, 0, x0 + w0, H], fill=(8, 12, 12, rng.randint(8, 26)))
    base.paste(fade, (0, 0), fade)
    base = Image.blend(base, Image.new("RGB", (W, H), (12, 16, 18)), 0.10)
    save_jpg(base, "mansion_left_poster.jpg", 92)


def make_shop_signs_v2():
    """Generic category shop boards (no invented business names), weathered paint finish."""
    signs = [
        ("PROVISION STORE", (122, 30, 32), (232, 224, 210), (200, 184, 158)),
        ("MOBILE REPAIRS", (22, 52, 108), (226, 232, 240), (182, 190, 208)),
        ("MEDICAL STORE", (220, 220, 212), (22, 92, 56), (22, 92, 56)),
        ("FAMILY FASHION", (108, 42, 82), (236, 222, 212), (208, 172, 118)),
        ("SWEETS & NAMKEEN", (190, 128, 38), (70, 24, 12), (116, 42, 20)),
        ("GENERAL STORE", (58, 82, 64), (232, 228, 210), (198, 186, 148)),
    ]
    import random as _random
    for i, (name, bg, fg, deco) in enumerate(signs):
        S = 2
        W, H = 1024 * S, 192 * S
        base = Image.new("RGB", (W, H), bg)
        base = ImageChops.multiply(base, vgrad(W, H, (236, 236, 236), (150, 150, 150)))
        d = ImageDraw.Draw(base)
        d.rectangle([10 * S, 10 * S, W - 10 * S, H - 10 * S], outline=deco, width=4 * S)
        f = font(SAIRA_BLACK if i != 4 else PLAYFAIR, 106 * S if i != 4 else 90 * S,
                 None if i in (0, 1) else ("ExtraBold" if i == 4 else "Bold"))
        tl = text_layer(name, f, fg + (255,), tracking=2.4 * S, pad=12)
        put(base, tl, center=(W * 0.5, H * 0.5))
        rng = _random.Random(900 + i)
        dust = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        dd = ImageDraw.Draw(dust)
        for _ in range(26):
            x0 = rng.uniform(0, W)
            w0 = rng.uniform(4 * S, 26 * S)
            dd.rectangle([x0, 0, x0 + w0, H], fill=(24, 20, 16, rng.randint(10, 34)))
        for _ in range(40):
            px, py = rng.uniform(0, W), rng.uniform(0, H)
            rr = rng.uniform(1 * S, 4 * S)
            dd.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(28, 24, 20, rng.randint(12, 32)))
        base.paste(dust, (0, 0), dust)
        img = base.resize((1024, 192), Image.LANCZOS)
        save_jpg(img, f"mansion_shop_sign_{i + 1}.jpg", 92)


def make_night_sky():
    """Deep night sky gradient backdrop for the street set (near-black zenith -> blue-grey city-glow horizon)."""
    W, H = 1024, 512
    top, mid, hor = (2, 4, 10), (8, 12, 24), (25, 32, 52)
    img = Image.new("RGB", (W, H))
    px = img.load()
    for y in range(H):
        t = y / (H - 1)
        if t < 0.60:
            k = (t / 0.60) ** 1.5
            c = tuple(int(top[i] + (mid[i] - top[i]) * k) for i in range(3))
        else:
            k = ((t - 0.60) / 0.40) ** 1.25
            c = tuple(int(mid[i] + (hor[i] - mid[i]) * k) for i in range(3))
        for x in range(W):
            px[x, y] = c
    rng = random.Random(77)
    img = ImageChops.add(img, radial_glow_layer(W, H, W * 0.42, H * 1.0, W * 0.55, H * 0.34, (24, 17, 10), 1.0))
    img = ImageChops.add(img, radial_glow_layer(W, H, W * 0.82, H * 0.98, W * 0.30, H * 0.22, (12, 16, 28), 1.0))
    # faint low cloud mottling, strongest near the horizon
    noise = fbm_tile(256, rng, 4).resize((W, H), Image.BICUBIC)
    grad = Image.new("L", (W, H))
    gp = grad.load()
    for y in range(H):
        v = int(255 * max(0.0, (y / (H - 1) - 0.42)) / 0.58) ** 2
        for x in range(W):
            gp[x, y] = min(255, v)
    cl = ImageChops.multiply(noise, grad).point(lambda v: int(v * 0.085))
    img = ImageChops.add(img, Image.merge("RGB", (cl.point(lambda v: int(v * 0.82)), cl.point(lambda v: int(v * 0.92)), cl)))
    save_jpg(img, "mansion_night_sky.jpg", 92)


def make_bay_glare():
    """Transparent glass-reflection overlay for the showroom bays (diagonal streaks + soft top glints)."""
    W, H = 640, 768
    img = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    streaks = [(-40, 0.10, 0.34), (90, 0.05, 0.26), (250, 0.07, 0.22), (430, 0.04, 0.18), (560, 0.06, 0.20)]
    for x0, wfrac, a in streaks:
        x1 = x0 + int(W * wfrac)
        d.polygon([(x0, H), (x1, H), (x1 + int(H * 0.55), 0), (x0 + int(H * 0.55), 0)], fill=(235, 244, 255, int(255 * a)))
    gl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gl)
    gd.ellipse([-W * 0.25, -H * 0.10, W * 0.75, H * 0.42], fill=(255, 255, 255, 58))
    gd.ellipse([W * 0.45, -H * 0.08, W * 1.20, H * 0.30], fill=(255, 255, 255, 40))
    gl = gl.filter(ImageFilter.GaussianBlur(36))
    out = Image.alpha_composite(img.filter(ImageFilter.GaussianBlur(6)), gl)
    # fade the overlay slightly toward the bottom so counters stay readable
    px = out.load()
    for y in range(H):
        k = 0.55 + 0.45 * (1.0 - y / H)
        for x in range(W):
            r, g, b, a = px[x, y]
            px[x, y] = (r, g, b, int(a * k))
    save_png(out, "mansion_bay_glare.png")


def _make_cream_dim():
    """Dimmed cream stucco for the thick chajja band (derived from the cream wall texture)."""
    src = os.path.join(TEX, "mansion_stucco_cream.jpg")
    im = Image.open(src).convert("RGB")
    r, g, b = im.split()
    r = r.point(lambda v: int(v * 0.82))
    g = g.point(lambda v: int(v * 0.79))
    b = b.point(lambda v: int(v * 0.72))
    out = Image.merge("RGB", (r, g, b)).resize((1024, 1024), Image.LANCZOS)
    save_jpg(out, "mansion_stucco_cream_dim.jpg", 90)


def make_cc0_night_copies():
    """Night-tinted derivatives of CC0 Poly Haven surface maps (asphalt / concrete pavers / shutter)
    so the GLB reads dark after dusk even without strong scene lights."""
    jobs = [
        ("ph_asphalt_04_diffuse.jpg", "mansion_road_diffuse.jpg", (0.58, 0.60, 0.68)),
        ("ph_concrete_pavers_02_diffuse.jpg", "mansion_pavement_diffuse.jpg", (0.70, 0.70, 0.74)),
        ("ph_painted_metal_shutter_diffuse.jpg", "mansion_shutter_navy.jpg", (0.30, 0.36, 0.52)),
        ("ph_plaster_grey_04_diffuse.jpg", "mansion_plaster_neutral.jpg", (0.52, 0.53, 0.56)),
    ]
    for src, dst, k in jobs:
        im = Image.open(os.path.join(TEX, src)).convert("RGB")
        r, g, b = im.split()
        r = r.point(lambda v: min(255, int(v * k[0])))
        g = g.point(lambda v: min(255, int(v * k[1])))
        b = b.point(lambda v: min(255, int(v * k[2])))
        out = Image.merge("RGB", (r, g, b))
        save_jpg(out, dst, 90)


if __name__ == "__main__":
    import sys as _sys
    only = set(_sys.argv[1:])
    def _want(name):
        return not only or name in only
    if _want("fascia"):
        make_kisna_fascia()
    if _want("ipec"):
        make_ipec_board()
    if _want("signs"):
        make_gym_sign()
        make_shop_signs_v2()
        make_pillar_poster()
    if _want("bays"):
        for t in "abcd":
            make_showroom_bay_v2(t)
        make_bay_glare()
    if _want("misc"):
        make_lobby()
        make_left_poster()
        make_night_sky()
        make_glow_soft()
        make_leaf_card()
        make_plate()
    if _want("stucco"):
        make_stucco("mansion_stucco_grime.jpg", (206, 192, 166), 5)
        make_stucco("mansion_stucco_dark.jpg", (150, 142, 128), 9)
        make_stucco("mansion_stucco_cream.jpg", (232, 226, 212), 13)
        _make_cream_dim()
        make_stucco("mansion_stucco_night.jpg", (104, 114, 138), 21)
        make_stucco("mansion_stucco_slate.jpg", (128, 134, 150), 23)
    if _want("cc0"):
        make_cc0_night_copies()
    print("ALL MANSION TEXTURES DONE")
