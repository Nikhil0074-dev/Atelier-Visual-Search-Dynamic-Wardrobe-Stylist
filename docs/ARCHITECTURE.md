# Architecture

Browser (Next.js) → nginx → NestJS API → PostgreSQL (structured data), Qdrant (CLIP vectors), Redis (BullMQ queue, weather cache), S3 (images) → FastAPI AI service (segmentation, embeddings, color).

**Upload flow:** validate signature → hash and dedupe → store original → queue job → AI service segments and returns a transparent cutout, thumbnail and metadata-free original → CLIP embedding + k-means color + vision-model attributes (Zod-validated) → Postgres + Qdrant. Quality failures (too small, blurry, no garment) mark the item "rejected" with a reason instead of guessing.

**Recommendation flow:** load clean, processed items → filter by occasion (and heat) → beam search per mode (safe, bold, weather) with per-base-piece pruning → diversity selection → deterministic scores (compatibility, occasion, weather) → an LLM only phrases the explanation, with a rules-based fallback.

**Principles:** scores are deterministic and server-side; the model never writes data; the client never supplies scores; every query is workspace-scoped; failures degrade (no Redis → no cache, no API key → rules-based text, AI service down → keyword search).

Endpoints: `docs/API.md` (generated from the code).
