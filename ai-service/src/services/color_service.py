"""Dominant garment colors via k-means on opaque pixels only (background excluded)."""
import io
import cv2, numpy as np
from PIL import Image
from sklearn.cluster import KMeans

NAMED = {
 "black": "#111111", "white": "#F5F5F5", "grey": "#808080", "charcoal": "#36454F", "navy": "#1B2A49", "blue": "#2F6DB5",
 "light blue": "#9CC3E6", "green": "#3A8F4F", "olive": "#6B6B2F", "khaki": "#B5A66A", "beige": "#D8C3A5", "cream": "#EFE6D0",
 "brown": "#6B4226", "tan": "#B58B5A", "red": "#C0272D", "burgundy": "#6D1A2A", "pink": "#E88CA5", "orange": "#E5782B",
 "yellow": "#E9C93B", "purple": "#6B3FA0", "teal": "#1F7A7A",
}
_names = list(NAMED)
_lab = cv2.cvtColor(np.array([[[int(h[i:i+2], 16) for i in (1, 3, 5)] for h in NAMED.values()]], dtype=np.uint8), cv2.COLOR_RGB2LAB)[0].astype(float)

def name_of(rgb) -> str:
    lab = cv2.cvtColor(np.array([[rgb]], dtype=np.uint8), cv2.COLOR_RGB2LAB)[0, 0].astype(float)
    return _names[int(np.argmin(((_lab - lab) ** 2).sum(axis=1)))]

def dominant(raw: bytes, k: int = 3) -> list[dict]:
    img = np.array(Image.open(io.BytesIO(raw)).convert("RGBA"))
    px = img[img[:, :, 3] > 200][:, :3]
    if len(px) < 50:
        return []
    if len(px) > 6000:
        px = px[np.random.default_rng(0).choice(len(px), 6000, replace=False)]
    km = KMeans(n_clusters=min(k, len(px)), n_init=3, random_state=0).fit(px)
    counts = np.bincount(km.labels_, minlength=km.n_clusters)
    out = []
    for i in np.argsort(-counts):
        share = counts[i] / counts.sum()
        if out and share < 0.08:
            continue
        c = km.cluster_centers_[i].round().astype(int)
        out.append({"hex": "#%02X%02X%02X" % tuple(c), "name": name_of(c), "share": round(float(share), 3)})
    return out
