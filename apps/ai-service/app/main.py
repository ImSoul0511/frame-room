from contextlib import asynccontextmanager
from threading import BoundedSemaphore

import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from transformers import AutoModel, AutoTokenizer

MODEL_ID = "google/siglip2-base-patch16-224"
MODEL_REVISION = "75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2"
MODEL_KEY = f"{MODEL_ID}@{MODEL_REVISION}:siglip2-rgb-exif-l2-v1"
encoder_slot = BoundedSemaphore()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.tokenizer = AutoTokenizer.from_pretrained(MODEL_ID, revision=MODEL_REVISION)
    app.state.model = AutoModel.from_pretrained(MODEL_ID, revision=MODEL_REVISION).eval().cpu()
    yield


app = FastAPI(title="FrameRoom AI Service", version="0.1.0", lifespan=lifespan)


class PhotoSearchQuery(BaseModel):
    text: str = Field(min_length=1, max_length=120)

@app.get("/health")
def health() -> dict[str, object]:
    return {"ok": True, "service": "ai-service"}


@app.post("/internal/photo-search/embed")
def embed_photo_search(query: PhotoSearchQuery) -> dict[str, object]:
    if not encoder_slot.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="photo_encoder_busy")
    try:
        inputs = app.state.tokenizer(
            [query.text],
            padding="max_length",
            truncation=True,
            max_length=app.state.model.config.text_config.max_position_embeddings,
            return_tensors="pt",
        )
        with torch.inference_mode():
            features = app.state.model.get_text_features(**inputs).float()[0]
            norm = features.norm()
            if features.shape != (768,) or not bool(torch.isfinite(norm)) or norm.item() <= 0:
                raise HTTPException(status_code=503, detail="invalid_embedding")
            return {"model": MODEL_KEY, "embedding": (features / norm).tolist()}
    finally:
        encoder_slot.release()
