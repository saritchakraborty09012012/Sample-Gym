"""Generate website gallery images, posters and OG covers from in-house Blender renders + supplied stills.

Run: python scripts/make-site-images.py
All outputs live under public/images/ inside the project workspace.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
RENDERS = ROOT / "blender" / "renders"
FONTS = ROOT / "blender" / "assets" / "fonts"
OUT_G = ROOT / "public" / "images" / "gallery"
OUT = ROOT / "public" / "images"
OUT_G.mkdir(parents=True, exist_ok=True)


def font(name, size):
    p = FONTS / name
    if p.exists():
        return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def save_webp(im, path, w, h, q=84):
    im = im.convert("RGB")
    # cover-crop to target aspect
    tw, th = w, h
    sw, sh = im.size
    scale = max(tw / sw, th / sh)
    nw, nh = int(round(sw * scale)), int(round(sh * scale))
    im2 = im.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - tw) // 2, (nh - th) // 2
    im2 = im2.crop((left, top, left + tw, top + th))
    if path.suffix.lower() == ".jpg":
        im2.save(path, "JPEG", quality=q, optimize=True, progressive=True)
    else:
        im2.save(path, "WEBP", quality=q, method=5)
    print("saved", path.relative_to(ROOT), im2.size, path.stat().st_size)


def render(asset, view):
    return Image.open(RENDERS / asset / f"{view}.png")


# ── Gallery ────────────────────────────────────────────────────────────────
save_webp(render("T3_GYM_FansChandelier_v01", "matched"), OUT_G / "entry-axis.webp", 1600, 1000, 84)
save_webp(render("T3_GYM_FansChandelier_v01", "three_quarter"), OUT_G / "studio-zone.webp", 1600, 1000, 84)
save_webp(render("T3_GYM_SpinBike_v01", "three_quarter"), OUT_G / "cardio-strip.webp", 1600, 1000, 84)
save_webp(render("T3_GYM_SquatRack_v01", "three_quarter"), OUT_G / "strength-zone.webp", 1600, 1000, 84)
save_webp(render("T3_GYM_Treadmill_v01", "three_quarter"), OUT_G / "treadmills.webp", 1600, 1000, 84)
save_webp(render("T3_ENTRY_StairDoors_v01", "matched"), OUT_G / "stair-doors.webp", 1600, 1000, 84)
save_webp(render("T3_CITY_ShreeMansion_v01", "hero"), OUT_G / "shree-mansion.webp", 1600, 1000, 85)

still = ROOT / "refs" / "gym_video" / "selected" / "03_entry_turf_lighting_f0256.jpg"
if still.exists():
    save_webp(Image.open(still), OUT_G / "reference-entry.webp", 1200, 1500, 82)
still2 = ROOT / "refs" / "gym_video" / "selected" / "08_studio_woodfloor_chandelier_mirror_f0721.jpg"
if still2.exists():
    save_webp(Image.open(still2), OUT_G / "reference-studio.webp", 1200, 1500, 82)


# ── Brand lockup (Pillow, original recreation) ─────────────────────────────
def brand_lockup(w=1600, h=1000):
    im = Image.new("RGB", (w, h), (7, 8, 10))
    d = ImageDraw.Draw(im)
    # subtle volt rule + grid glows
    glow = Image.new("RGB", (w, h), (7, 8, 10))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([w * 0.1, h * 0.25, w * 0.9, h * 0.95], fill=(22, 30, 10))
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    im = Image.blend(im, glow, 0.55)
    d = ImageDraw.Draw(im)
    for x in range(0, w, 80):
        d.line([(x, 0), (x, h)], fill=(15, 17, 19), width=1)
    for y in range(0, h, 80):
        d.line([(0, y), (w, y)], fill=(15, 17, 19), width=1)
    f_club = font("SairaCondensed-ExtraBold.ttf", 170)
    f_t = font("SairaCondensed-Black.ttf", 430)
    f_3 = font("SairaCondensed-Black.ttf", 430)
    f_gym = font("SairaCondensed-Black.ttf", 170)
    f_sub = font("Manrope-Variable.ttf", 34) if (FONTS / "Manrope-Variable.ttf").exists() else ImageFont.load_default()
    # italic shear helper
    def draw_italic(txt, fnt, x, y, fill, shear=0.16):
        pad = 60
        bb = fnt.getbbox(txt)
        tw, th = bb[2] - bb[0] + pad * 2, bb[3] - bb[1] + pad * 2
        layer = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.text((pad - bb[0], pad - bb[1]), txt, font=fnt, fill=fill)
        # shear around baseline
        layer = layer.transform((tw + int(th * shear), th), Image.AFFINE, (1, shear, -shear * th, 0, 1, 0), resample=Image.BICUBIC)
        return layer, (int(x - pad), int(y - pad))

    # layout: CLUB on top-left small, T3 huge centered, GYM to the right
    lc, pc = draw_italic("CLUB", f_club, w * 0.275, h * 0.14, (245, 247, 242, 255))
    im.paste(lc, pc, lc)
    # T (volt)
    lt, pt = draw_italic("T", f_t, w * 0.315, h * 0.26, (200, 245, 59, 255), 0.2)
    im.paste(lt, pt, lt)
    # 3 (white)
    l3, p3 = draw_italic("3", f_3, w * 0.485, h * 0.26, (245, 247, 242, 255), 0.14)
    im.paste(l3, p3, l3)
    # GYM top-right
    lg, pg = draw_italic("GYM", f_gym, w * 0.675, h * 0.135, (245, 247, 242, 255))
    im.paste(lg, pg, lg)
    # volt light line + subline
    d.rectangle([w * 0.22, h * 0.745, w * 0.78, h * 0.754], fill=(200, 245, 59))
    sub = "SECTOR 4  ·  BOKARO"
    try:
        sw = d.textlength(sub, font=f_sub)
    except Exception:
        sw = 300
    d.text(((w - sw) / 2, h * 0.78), sub, font=f_sub, fill=(154, 163, 173))
    return im


lock = brand_lockup()
save_webp(lock, OUT_G / "brand-lockup.webp", 1600, 1000, 86)

# ── Journey poster (sky) + join poster ─────────────────────────────────────
sky = Image.open(OUT / "journey-night-sky.webp")
save_webp(sky, OUT / "journey-poster.webp", 1600, 1000, 84)

# Join page poster: night street hero with dark gradient + brand text baked (LCP-friendly <img>)
def _mansion_hero(w, h):
    """Landscape night hero render of Shree Mansion (falls back to the street/three_quarter view)."""
    for view in ("hero", "street", "three_quarter"):
        try:
            base = render("T3_CITY_ShreeMansion_v01", view).convert("RGB")
            break
        except FileNotFoundError:
            continue
    else:
        raise FileNotFoundError("no Shree Mansion render found")
    sw, sh = base.size
    scale = max(w / sw, h / sh)
    bw, bh = int(round(sw * scale)), int(round(sh * scale))
    base = base.resize((bw, bh), Image.LANCZOS)
    left = max(0, (bw - w) // 2)
    top = max(0, bh - h)  # keep the building's ground line / street at the bottom of the crop
    return base.crop((left, top, left + w, top + h))


def join_poster():
    w, h = 1280, 800
    base = _mansion_hero(w, h)
    # dark gradient overlay
    grad = Image.new("L", (1, h), 0)
    for y in range(h):
        t = y / h
        grad.putpixel((0, y), int(60 + 190 * (t ** 1.4)))
    dark = Image.new("RGB", (w, h), (7, 8, 10))
    base = Image.composite(dark, base, grad.resize((w, h)))
    d = ImageDraw.Draw(base)
    f1 = font("SairaCondensed-Black.ttf", 128)
    f2 = font("SairaCondensed-ExtraBold.ttf", 46)
    f3 = font("Manrope-Variable.ttf", 26) if (FONTS / "Manrope-Variable.ttf").exists() else ImageFont.load_default()
    d.text((64, 420), "CLUB ", font=f1, fill=(245, 247, 242))
    tw = d.textlength("CLUB ", font=f1)
    d.text((64 + tw, 420), "T", font=f1, fill=(200, 245, 59))
    tw2 = d.textlength("CLUB T", font=f1)
    d.text((64 + tw2, 420), "3", font=f1, fill=(245, 247, 242))
    tw3 = d.textlength("CLUB T3", font=f1)
    d.text((64 + tw3 + 22, 420), "GYM", font=f1, fill=(245, 247, 242))
    d.rectangle([68, 566, 380, 573], fill=(200, 245, 59))
    d.text((64, 596), "2ND FLOOR, SHREE MANSION  ·  SECTOR 4, BOKARO", font=f2, fill=(245, 247, 242))
    return base


save_webp(join_poster(), OUT / "join-poster.webp", 1280, 800, 80)

# ── OG cover 1200x630 ──────────────────────────────────────────────────────
def og_cover():
    w, h = 1200, 630
    bg = _mansion_hero(w, h)
    grad = Image.new("L", (1, h), 0)
    for y in range(h):
        grad.putpixel((0, y), int(40 + 200 * (min(1.0, y / (h * 0.95)) ** 1.3)))
    bg = Image.composite(Image.new("RGB", (w, h), (7, 8, 10)), bg, grad.resize((w, h)))
    d = ImageDraw.Draw(bg)
    f_big = font("SairaCondensed-Black.ttf", 118)
    f_mid = font("SairaCondensed-Bold.ttf", 44)
    f_sm = font("Manrope-Variable.ttf", 26) if (FONTS / "Manrope-Variable.ttf").exists() else ImageFont.load_default()
    x, y = 56, 330
    parts = [("CLUB ", (245, 247, 242)), ("T", (200, 245, 59)), ("3", (245, 247, 242)), (" GYM", (245, 247, 242))]
    for txt, col in parts:
        d.text((x, y), txt, font=f_big, fill=col)
        x += d.textlength(txt, font=f_big)
    d.rectangle([60, 466, 320, 472], fill=(200, 245, 59))
    d.text((58, 492), "SECTOR 4, BOKARO STEEL CITY", font=f_mid, fill=(245, 247, 242))
    d.text((60, 554), "2nd Floor, Shree Mansion · City Centre · Gym & fitness centre", font=f_sm, fill=(205, 212, 220))
    return bg


save_webp(og_cover(), OUT / "og-cover.jpg", 1200, 630, 88)
print("site images done")
