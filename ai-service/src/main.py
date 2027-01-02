from fastapi import FastAPI, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from .pipeline import clean_bytes, crop_bytes, detect_items, process
from .services.color_service import dominant

app = FastAPI(title="Atelier AI Service")

class TextIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)

@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service", "phase": 3}

@app.post("/process")
async def process_image(file: UploadFile = File(...), crop_x: float | None = Form(None), crop_y: float | None = Form(None), crop_w: float | None = Form(None), crop_h: float | None = Form(None)):
    crop = None
    if None not in (crop_x, crop_y, crop_w, crop_h):
        if not (0 <= crop_x <= 1 and 0 <= crop_y <= 1 and 0 < crop_w <= 1 and 0 < crop_h <= 1 and crop_x + crop_w <= 1.001 and crop_y + crop_h <= 1.001):
            raise HTTPException(status_code=422, detail="crop must lie inside the photo")
        crop = (crop_x, crop_y, crop_w, crop_h)
    return process(await file.read(), crop)

@app.post("/crop")
async def crop(file: UploadFile = File(...), x: float = Form(...), y: float = Form(...), w: float = Form(...), h: float = Form(...)):
    if not (0 <= x <= 1 and 0 <= y <= 1 and 0 < w <= 1 and 0 < h <= 1 and x + w <= 1.001 and y + h <= 1.001):
        raise HTTPException(status_code=422, detail="crop must lie inside the photo")
    try:
        return Response(content=crop_bytes(await file.read(), (x, y, w, h)), media_type="image/jpeg")
    except Exception:
        raise HTTPException(status_code=422, detail="Not a readable image")

@app.post("/detect")
async def detect(file: UploadFile = File(...)):
    return detect_items(await file.read())

@app.post("/sanitize")
async def sanitize(file: UploadFile = File(...)):
    try:
        return Response(content=clean_bytes(await file.read()), media_type="image/jpeg")
    except Exception:
        raise HTTPException(status_code=422, detail="Not a readable image")

@app.post("/color")
async def color(file: UploadFile = File(...)):
    return {"colors": dominant(await file.read())}

# CLIP is imported lazily so the service starts fast and /process works without torch weights.
@app.get("/embed/info")
def embed_info():
    from .models import clip_model
    return clip_model.info()

@app.post("/embed/image")
async def embed_image(file: UploadFile = File(...)):
    from .models import clip_model
    return clip_model.embed_image(await file.read())

@app.post("/embed/text")
def embed_text(body: TextIn):
    from .models import clip_model
    return clip_model.embed_text(body.text)
