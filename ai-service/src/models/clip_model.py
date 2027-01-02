"""OpenCLIP wrapper. The embedding dimension is read from the loaded model, never hardcoded."""
import io, os, threading
import torch
from PIL import Image

NAME = os.getenv("CLIP_MODEL", "ViT-L-14")
PRETRAINED = os.getenv("CLIP_PRETRAINED", "laion2b_s32b_b82k")
_lock, _state = threading.Lock(), {}

def _load():
    with _lock:
        if not _state:
            import open_clip
            model, _, pre = open_clip.create_model_and_transforms(NAME, pretrained=PRETRAINED)
            model.eval()
            _state.update(model=model, pre=pre, tok=open_clip.get_tokenizer(NAME), dim=int(model.visual.output_dim))
    return _state

def info() -> dict:
    s = _load()
    return {"model": NAME, "pretrained": PRETRAINED, "dimension": s["dim"]}

def _norm(v: torch.Tensor) -> list[float]:
    return (v / v.norm(dim=-1, keepdim=True))[0].tolist()

@torch.no_grad()
def embed_image(raw: bytes) -> dict:
    s = _load()
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    bg = Image.new("RGB", img.size, (255, 255, 255)); bg.paste(img, mask=img.split()[3])  # flatten transparency onto white
    vec = _norm(s["model"].encode_image(s["pre"](bg).unsqueeze(0)))
    return {**info(), "vector": vec}

@torch.no_grad()
def embed_text(text: str) -> dict:
    s = _load()
    return {**info(), "vector": _norm(s["model"].encode_text(s["tok"]([text])))}
