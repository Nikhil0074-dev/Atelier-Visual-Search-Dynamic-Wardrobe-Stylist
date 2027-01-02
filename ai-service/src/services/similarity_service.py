"""Threshold evaluation for duplicate detection."""
import numpy as np

def cosine(a, b) -> float:
    a, b = np.asarray(a, float), np.asarray(b, float)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)))

def sweep(scores, labels, thresholds=None):
    """Precision/recall/F1 for 'score >= t means duplicate'. labels: 1 = truly the same garment."""
    s, y = np.asarray(scores, float), np.asarray(labels, int)
    out = []
    for t in (thresholds if thresholds is not None else np.round(np.arange(0.60, 1.0, 0.01), 2)):
        pred = s >= t
        tp = int((pred & (y == 1)).sum()); fp = int((pred & (y == 0)).sum()); fn = int((~pred & (y == 1)).sum())
        p = tp / (tp + fp) if tp + fp else 1.0
        r = tp / (tp + fn) if tp + fn else 0.0
        out.append({"threshold": float(t), "precision": round(p, 3), "recall": round(r, 3), "f1": round(2 * p * r / (p + r), 3) if p + r else 0.0})
    return out
