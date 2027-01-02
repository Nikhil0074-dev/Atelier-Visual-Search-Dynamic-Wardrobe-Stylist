"""Pick duplicate/similar thresholds from YOUR labeled photos.

pairs.csv columns: a,b,duplicate   (file names inside the images dir; duplicate = 1 if the same garment, else 0)
Include hard negatives: same color/category but different garments.

  python scripts/calibrate_threshold.py pairs.csv ./images
"""
import base64, csv, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.models import clip_model
from src.pipeline import process
from src.services.similarity_service import cosine, sweep

def embed(path: Path):
    raw = path.read_bytes()
    out = process(raw)  # same preprocessing as production
    return clip_model.embed_image(base64.b64decode(out["processed"]) if out["ok"] else raw)["vector"]

def main(csv_path, img_dir):
    img_dir, cache, scores, labels = Path(img_dir), {}, [], []
    for row in csv.DictReader(open(csv_path)):
        for k in ("a", "b"):
            if row[k] not in cache:
                cache[row[k]] = embed(img_dir / row[k])
        scores.append(cosine(cache[row["a"]], cache[row["b"]])); labels.append(int(row["duplicate"]))
    table = sweep(scores, labels)
    print("threshold precision recall f1")
    for r in table:
        print(f'{r["threshold"]:.2f}      {r["precision"]:.3f}     {r["recall"]:.3f}  {r["f1"]:.3f}')
    best = max(table, key=lambda r: r["f1"])
    safe = [r for r in table if r["precision"] >= 0.95]
    print(f'\nBest F1: {best["threshold"]} (f1 {best["f1"]})')
    if safe: print(f'Lowest threshold with precision >= 0.95: {min(safe, key=lambda r: r["threshold"])["threshold"]}  -> use as DUPLICATE_THRESHOLD')
    print(f'{len(scores)} pairs, {sum(labels)} duplicates. Fewer than ~100 pairs gives a noisy answer.')

if __name__ == "__main__":
    main(*sys.argv[1:3])
