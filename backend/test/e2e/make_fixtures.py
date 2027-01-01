"""Synthetic garment photos (noisy background so the blur check passes). Usage: python make_fixtures.py ./fixtures"""
import sys, pathlib
import numpy as np
from PIL import Image, ImageDraw
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "fixtures"); out.mkdir(exist_ok=True)
def photo(name, color, shape):
    rng = np.random.default_rng(abs(hash(name)) % 1000)
    im = Image.fromarray(rng.integers(200, 232, (600, 600, 3)).astype("uint8")); d = ImageDraw.Draw(im)
    if shape == "top": [d.rectangle(b, fill=color) for b in ([150, 120, 450, 500], [90, 120, 150, 300], [450, 120, 510, 300])]
    elif shape == "bottom": [d.rectangle(b, fill=color) for b in ([170, 80, 290, 540], [310, 80, 430, 540], [170, 80, 430, 160])]
    elif shape == "shoes": d.rectangle([90, 280, 510, 420], fill=color); d.rectangle([90, 400, 510, 440], fill=(240, 240, 235))
    elif shape == "coat": [d.rectangle(b, fill=color) for b in ([140, 60, 460, 560], [80, 70, 140, 360], [460, 70, 520, 360])]
    im.save(out / f"{name}.png")
for n, c, s in [("top-navy", (27, 42, 73), "top"), ("top-white", (241, 239, 233), "top"), ("bottom-olive", (107, 107, 47), "bottom"),
                ("bottom-grey", (138, 141, 144), "bottom"), ("shoes-brown", (107, 66, 38), "shoes"), ("coat-beige", (216, 195, 165), "coat")]: photo(n, c, s)
# one photo with two garments side by side (a .jpg so the single-item tests ignore it)
im = Image.fromarray(np.random.default_rng(5).integers(200, 232, (600, 900, 3)).astype("uint8")); d = ImageDraw.Draw(im)
for b in ([80, 110, 330, 430], [20, 110, 80, 290], [330, 110, 390, 290]): d.rectangle(b, fill=(27, 42, 73))
for b in ([520, 100, 640, 520], [660, 100, 780, 520], [520, 100, 780, 190]): d.rectangle(b, fill=(107, 107, 47))
im.save(out / "multi.jpg")
e = Image.Exif(); e[0x010F] = "SecretCameraMaker"   # an outfit selfie-style photo carrying metadata
Image.fromarray(np.random.default_rng(7).integers(60, 200, (900, 600, 3)).astype("uint8")).save(out / "outfit-photo.jpg", exif=e)
print("fixtures written to", out)
