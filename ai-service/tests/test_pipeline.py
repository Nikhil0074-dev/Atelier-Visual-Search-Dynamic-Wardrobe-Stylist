import base64, io, sys, pathlib, types
import numpy as np
import pytest
from PIL import Image, ImageDraw
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from src import pipeline
from src.pipeline import process
from src.services.color_service import dominant
from src.services.similarity_service import cosine, sweep

def _fake_rembg(include_red=True):
    def remove(image, session=None):
        rgba = image.convert("RGBA")
        pixels = np.asarray(rgba.convert("RGB"))
        red, green, blue = pixels[:, :, 0], pixels[:, :, 1], pixels[:, :, 2]
        navy = (blue > red * 1.7) & (blue > green * 1.35)
        olive = (red > blue * 1.5) & (green > blue * 1.5) & (np.abs(red.astype(int) - green.astype(int)) < 30)
        red_item = (red > green * 1.5) & (red > blue * 1.5)
        mask = navy | olive | (red_item if include_red else False)
        rgba.putalpha(Image.fromarray((mask * 255).astype("uint8")))
        return rgba
    return remove

@pytest.fixture(autouse=True)
def mock_rembg(monkeypatch):
    monkeypatch.setitem(sys.modules, "rembg", types.SimpleNamespace(remove=_fake_rembg()))
    monkeypatch.setattr(pipeline, "_rembg", lambda: None)

def garment(exif=False) -> bytes:
    rng = np.random.default_rng(1)
    im = Image.fromarray(rng.integers(200, 230, (600, 600, 3)).astype("uint8")); d = ImageDraw.Draw(im)
    d.rectangle([150, 120, 450, 500], fill=(20, 40, 90)); d.rectangle([90, 120, 150, 300], fill=(20, 40, 90)); d.rectangle([450, 120, 510, 300], fill=(20, 40, 90))
    buf = io.BytesIO(); kw = {}
    if exif:
        e = Image.Exif(); e[0x010F] = "SecretCameraMaker"; e[0x0110] = "Model"; kw["exif"] = e
    im.save(buf, "JPEG", **kw); return buf.getvalue()

def test_garment_is_segmented_and_colored():
    out = process(garment())
    assert out["ok"] and out["quality"] > 0.3
    png = base64.b64decode(out["processed"])
    assert Image.open(io.BytesIO(png)).mode == "RGBA"
    assert dominant(png)[0]["name"] == "navy"

def test_original_copy_has_no_metadata():
    raw = garment(exif=True)
    assert len(Image.open(io.BytesIO(raw)).getexif()) > 0, "fixture must carry EXIF"
    clean = Image.open(io.BytesIO(base64.b64decode(process(raw)["original_clean"])))
    assert len(clean.getexif()) == 0

def test_rejects_small_blurry_and_empty():
    tiny = io.BytesIO(); Image.new("RGB", (100, 100)).save(tiny, "PNG")
    assert not process(tiny.getvalue())["ok"] and "small" in process(tiny.getvalue())["reason"]
    flat = io.BytesIO(); Image.new("RGB", (600, 600), (128, 128, 128)).save(flat, "JPEG")
    assert "blurry" in process(flat.getvalue())["reason"]
    assert not process(b"not an image")["ok"]

def scene() -> bytes:
    rng = np.random.default_rng(1)
    im = Image.fromarray(rng.integers(200, 230, (600, 900, 3)).astype("uint8")); d = ImageDraw.Draw(im)
    for b in ([80, 120, 380, 500], [20, 120, 80, 300], [380, 120, 440, 300]): d.rectangle(b, fill=(20, 40, 90))   # the garment, on the left
    d.ellipse([620, 200, 820, 400], fill=(200, 30, 30))                                                          # an unrelated object on the right
    buf = io.BytesIO(); im.save(buf, "JPEG"); return buf.getvalue()

def test_crop_limits_the_area_and_rejects_tiny_crops():
    raw = scene(); full = process(raw); left = process(raw, crop=(0.0, 0.0, 0.55, 1.0))
    assert full["ok"] and left["ok"] and left["width"] < full["width"] * 0.7, (full.get("width"), left.get("width"))  # the cutout no longer includes the other object
    tiny = process(raw, crop=(0.4, 0.4, 0.1, 0.1)); assert not tiny["ok"] and "small" in tiny["reason"]
    assert process(raw, crop=None)["ok"]

def two_garments() -> bytes:
    rng = np.random.default_rng(5)
    im = Image.fromarray(rng.integers(200, 232, (600, 900, 3)).astype("uint8")); d = ImageDraw.Draw(im)
    for b in ([80, 110, 330, 430], [20, 110, 80, 290], [330, 110, 390, 290]): d.rectangle(b, fill=(27, 42, 73))      # navy top, left
    for b in ([520, 100, 640, 520], [660, 100, 780, 520], [520, 100, 780, 190]): d.rectangle(b, fill=(107, 107, 47))  # olive trousers, right
    buf = io.BytesIO(); im.save(buf, "JPEG"); return buf.getvalue()

def test_detects_separate_garments_and_ignores_the_rest(monkeypatch):
    monkeypatch.setitem(sys.modules, "rembg", types.SimpleNamespace(remove=_fake_rembg(include_red=False)))
    from src.pipeline import detect_items
    two = detect_items(two_garments()); assert two["ok"] and len(two["boxes"]) == 2
    left, right = two["boxes"]; assert left["x"] < right["x"] and all(0 <= b["x"] and b["x"] + b["w"] <= 1.0001 and b["y"] + b["h"] <= 1.0001 for b in two["boxes"])
    assert len(detect_items(garment())["boxes"]) == 1                                      # one garment: one box
    blank = io.BytesIO(); Image.fromarray(np.random.default_rng(2).integers(200, 232, (600, 600, 3)).astype("uint8")).save(blank, "JPEG")
    assert detect_items(blank.getvalue())["boxes"] == []                                    # nothing to find: no boxes, no invention
    assert not detect_items(b"nope")["ok"]

def test_crop_bytes_returns_just_that_region_without_metadata():
    from src.pipeline import crop_bytes
    e = Image.Exif(); e[0x010F] = "SecretCameraMaker"; buf = io.BytesIO(); Image.new("RGB", (1000, 500), (9, 9, 9)).save(buf, "JPEG", exif=e)
    out = crop_bytes(buf.getvalue(), (0.5, 0.0, 0.25, 1.0)); img = Image.open(io.BytesIO(out))
    assert img.size == (250, 500) and b"SecretCameraMaker" not in out

def test_sanitize_strips_metadata_and_resizes():
    from src.pipeline import clean_bytes
    big = Image.new("RGB", (3200, 2000), (10, 20, 30)); e = Image.Exif(); e[0x010F] = "SecretCameraMaker"
    buf = io.BytesIO(); big.save(buf, "JPEG", exif=e); raw = buf.getvalue()
    assert b"SecretCameraMaker" in raw
    out = clean_bytes(raw); img = Image.open(io.BytesIO(out))
    assert b"SecretCameraMaker" not in out and len(img.getexif()) == 0 and max(img.size) == 1600

def test_threshold_sweep():
    rng = np.random.default_rng(0)
    pos, neg = rng.normal(.93, .03, 200), rng.normal(.78, .06, 200)
    best = max(sweep(np.r_[pos, neg], np.r_[np.ones(200), np.zeros(200)]), key=lambda r: r["f1"])
    assert 0.82 <= best["threshold"] <= 0.92 and best["f1"] > 0.9
    assert abs(cosine([1, 0], [1, 1]) - 0.7071) < 1e-3
