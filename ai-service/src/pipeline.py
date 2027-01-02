"""Image ingestion pipeline: validate -> orient -> segment -> crop -> normalize -> thumbnail."""
import base64, io
import cv2, numpy as np
from PIL import Image, ImageOps

MIN_SIDE, BLUR_MIN, MIN_COVERAGE, MAX_SIDE, THUMB = 256, 40.0, 0.02, 1024, 320
_session = None

def _rembg():
    global _session
    if _session is None:
        from rembg import new_session
        _session = new_session("u2net")
    return _session

def _b64(img: Image.Image, fmt: str, **kw) -> str:
    buf = io.BytesIO(); img.save(buf, fmt, **kw); return base64.b64encode(buf.getvalue()).decode()

def _process(raw: bytes, crop=None) -> dict:
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    except Exception:
        return {"ok": False, "reason": "This file could not be read as an image."}
    if crop:  # user-drawn area (x, y, w, h as fractions of the oriented photo): segment only inside it
        W, H = img.size; x, y, cw, ch = crop
        img = img.crop((max(0, int(x * W)), max(0, int(y * H)), min(W, int((x + cw) * W)), min(H, int((y + ch) * H))))
    w, h = img.size
    if min(w, h) < MIN_SIDE:
        return {"ok": False, "reason": f"Image is too small ({w}x{h}). Use at least {MIN_SIDE}px on the short side."}
    gray = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2GRAY)
    sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    if sharp < BLUR_MIN:
        return {"ok": False, "reason": "Photo is too blurry. Retake it in good light."}

    from rembg import remove
    cut = remove(img, session=_rembg()).convert("RGBA")
    alpha = np.array(cut)[:, :, 3]
    if (alpha > 128).mean() < MIN_COVERAGE:
        return {"ok": False, "reason": "No clear garment found. Place the item on a plain surface."}
    ys, xs = np.where(alpha > 16)
    pad = int(0.03 * max(w, h))
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad, w), min(ys.max() + pad, h))
    cut = cut.crop(box)
    cut.thumbnail((MAX_SIDE, MAX_SIDE))
    thumb = Image.new("RGBA", cut.size, (30, 42, 45, 255)); thumb.alpha_composite(cut)
    thumb = thumb.convert("RGB"); thumb.thumbnail((THUMB, THUMB))
    quality = round(min(1.0, sharp / 300) * 0.6 + min(1.0, min(w, h) / 1024) * 0.4, 3)
    return {"ok": True, "processed": _b64(cut, "PNG"), "thumbnail": _b64(thumb, "WEBP", quality=85),
            "quality": quality, "width": cut.size[0], "height": cut.size[1]}


def _clean(raw: bytes) -> str:
    """Re-encode the upload with orientation applied and ALL metadata (EXIF, GPS) dropped."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    return _b64(img, "JPEG", quality=92)

def detect_items(raw: bytes, min_area: float = 0.03, max_items: int = 8) -> dict:
    """Find separate garments in one photo: segment the foreground, merge nearby fragments, keep each large connected region.
    Boxes are fractions of the oriented photo (x, y, w, h), padded a little and ordered left to right."""
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    except Exception:
        return {"ok": False, "reason": "This file could not be read as an image.", "boxes": []}
    img.thumbnail((768, 768))  # detection does not need full resolution
    from rembg import remove
    mask = (np.array(remove(img, session=_rembg()).convert("RGBA"))[:, :, 3] > 128).astype(np.uint8)
    k = max(3, int(0.02 * max(mask.shape)))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))  # a sleeve split from its body is still one garment
    n, _, stats, _ = cv2.connectedComponentsWithStats(mask)
    h, w = mask.shape; pad = 0.03; boxes = []
    for i in range(1, n):
        x, y, bw, bh, area = [int(v) for v in stats[i]]
        if area / (w * h) < min_area: continue
        nx, ny = max(0.0, x / w - pad), max(0.0, y / h - pad)
        boxes.append({"x": round(nx, 4), "y": round(ny, 4), "w": round(min(1.0, (x + bw) / w + pad) - nx, 4), "h": round(min(1.0, (y + bh) / h + pad) - ny, 4)})
    boxes.sort(key=lambda b: b["x"] + b["w"] / 2)
    return {"ok": True, "boxes": boxes[:max_items]}

def crop_bytes(raw: bytes, box: tuple) -> bytes:
    """The region of the oriented photo (x, y, w, h as fractions) as a metadata-free JPEG."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB"); W, H = img.size; x, y, w, h = box
    img = img.crop((max(0, int(x * W)), max(0, int(y * H)), min(W, int((x + w) * W)), min(H, int((y + h) * H))))
    buf = io.BytesIO(); img.save(buf, "JPEG", quality=92); return buf.getvalue()

def clean_bytes(raw: bytes, max_side: int = 1600) -> bytes:
    """Metadata-free JPEG for user photos (EXIF/GPS dropped, orientation applied, downscaled)."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    img.thumbnail((max_side, max_side))
    buf = io.BytesIO(); img.save(buf, "JPEG", quality=88); return buf.getvalue()

def process(raw: bytes, crop=None) -> dict:
    out = _process(raw, crop)
    try:
        out["original_clean"] = _clean(raw)
    except Exception:
        pass
    return out
