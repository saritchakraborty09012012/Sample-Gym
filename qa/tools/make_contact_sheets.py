"""Build 2x2 QA contact sheets (matched/front/side/three_quarter) into qa/contact_sheets/."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
RENDERS = ROOT / "blender" / "renders"
OUT = ROOT / "qa" / "contact_sheets"
OUT.mkdir(parents=True, exist_ok=True)
VIEWS = ["matched", "front", "side", "three_quarter"]
TILE = (960, 720)


def _font(size):
    for name in ("arialbd.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except Exception:
            continue
    return ImageFont.load_default()


FONT = _font(26)


def build(asset_dir: Path):
    tiles = []
    for v in VIEWS:
        p = asset_dir / f"{v}.png"
        if not p.exists():
            return None
        im = Image.open(p).convert("RGB").resize(TILE, Image.LANCZOS)
        d = ImageDraw.Draw(im, "RGBA")
        label = f"{asset_dir.name}  ·  {v}"
        tw = d.textlength(label, font=FONT)
        d.rectangle([18, 16, 18 + tw + 24, 16 + 40], fill=(7, 8, 10, 170))
        d.text((30, 21), label, fill=(245, 247, 242, 255), font=FONT)
        tiles.append(im)
    sheet = Image.new("RGB", (TILE[0] * 2, TILE[1] * 2), (7, 8, 10))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 2) * TILE[0], (i // 2) * TILE[1]))
    out = OUT / f"{asset_dir.name}.jpg"
    sheet.save(out, quality=88, optimize=True)
    return out


if __name__ == "__main__":
    for d in sorted(RENDERS.iterdir()):
        if d.is_dir() and any((d / f"{v}.png").exists() for v in VIEWS):
            out = build(d)
            print("sheet", out.name if out else f"SKIP {d.name}")
