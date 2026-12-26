"""Trim the public GLB copies so the journey stays inside its size budget.

Usage: python scripts/optimize-glb.py [glb ...]   (default: every public/models/*.glb)

Re-encodes only the embedded raster images (resize / JPEG quality) inside each GLB; mesh data is untouched.
Masters stay in blender/exports/.
"""
import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_MODELS = ROOT / "public" / "models"

MAX_DIM = 1024
MIN_BYTES = 140 * 1024


def parse_glb(data: bytes):
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError("not a GLB v2 file")
    off = 12
    jlen, jtype = struct.unpack_from("<II", data, off)
    if jtype != 0x4E4F534A:
        raise ValueError("first chunk is not JSON")
    j = json.loads(data[off + 8: off + 8 + jlen].decode("utf-8"))
    off += 8 + jlen
    blen, btype = struct.unpack_from("<II", data, off)
    if btype != 0x004E4942:
        raise ValueError("second chunk is not BIN")
    binary = data[off + 8: off + 8 + blen]
    return j, binary


def write_glb(j, binary: bytes) -> bytes:
    js = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    js += b" " * ((4 - len(js) % 4) % 4)
    bin_pad = binary + b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_pad)
    out = bytearray()
    out += struct.pack("<4sII", b"glTF", 2, total)
    out += struct.pack("<II", len(js), 0x4E4F534A)
    out += js
    out += struct.pack("<II", len(bin_pad), 0x004E4942)
    out += bin_pad
    return bytes(out)


def shrink_image(raw: bytes, mime: str):
    try:
        im = Image.open(io.BytesIO(raw))
        im.load()
    except Exception:
        return raw, mime
    w, h = im.size
    big = max(w, h) > MAX_DIM
    if len(raw) < MIN_BYTES and not big:
        return raw, mime
    has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    if has_alpha and im.mode == "RGBA":
        lo, _hi = im.getchannel("A").getextrema()
        has_alpha = lo < 250
    scale = min(1.0, MAX_DIM / float(max(w, h)))
    if scale < 1.0:
        im = im.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
    buf = io.BytesIO()
    if has_alpha:
        im.save(buf, "PNG", optimize=True)
        new_mime = "image/png"
    else:
        im.convert("RGB").save(buf, "JPEG", quality=82, optimize=True, progressive=True)
        new_mime = "image/jpeg"
    out = buf.getvalue()
    if len(out) >= len(raw):
        return raw, mime
    return out, new_mime


def optimize(path: Path):
    data = path.read_bytes()
    j, binary = parse_glb(data)
    views = j.get("bufferViews", [])
    images = j.get("images", [])
    img_by_view = {}
    for idx, img in enumerate(images):
        bv = img.get("bufferView")
        if isinstance(bv, int):
            img_by_view.setdefault(bv, []).append(idx)
    raw_views = []
    for bv in views:
        o = bv.get("byteOffset", 0)
        raw_views.append(binary[o:o + bv["byteLength"]])
    changed = 0
    for vi, imgs in img_by_view.items():
        for idx in imgs:
            mime = images[idx].get("mimeType", "image/jpeg")
            new_raw, new_mime = shrink_image(raw_views[vi], mime)
            if new_raw is not raw_views[vi] and len(new_raw) < len(raw_views[vi]):
                raw_views[vi] = new_raw
                images[idx]["mimeType"] = new_mime
                if "name" in images[idx]:
                    base = images[idx]["name"].rsplit(".", 1)[0]
                    images[idx]["name"] = base + (".png" if new_mime == "image/png" else ".jpg")
                changed += 1
    if not changed:
        print(f"{path.name}: no change ({len(data) / 1048576:.2f} MB)")
        return
    new_bin = bytearray()
    for bv, raw in zip(views, raw_views):
        pad = (4 - len(new_bin) % 4) % 4
        if pad:
            new_bin += b"\x00" * pad
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(raw)
        new_bin += raw
    j["buffers"][0]["byteLength"] = len(new_bin)
    out = write_glb(j, bytes(new_bin))
    # sanity: re-parse the new container
    j2, b2 = parse_glb(out)
    assert len(j2.get("images", [])) == len(images)
    path.write_bytes(out)
    print(f"{path.name}: {len(data) / 1048576:.2f} -> {len(out) / 1048576:.2f} MB ({changed} images re-encoded)")


def main():
    args = sys.argv[1:]
    paths = [Path(a) for a in args] if args else sorted(PUBLIC_MODELS.glob("*.glb"))
    for p in paths:
        if not p.is_absolute():
            p = (Path.cwd() / p)
        optimize(p)
    total = sum(p.stat().st_size for p in PUBLIC_MODELS.glob("*.glb"))
    print(f"public/models total: {total / 1048576:.2f} MB")


if __name__ == "__main__":
    main()
