# Atelier – Visual Search & Dynamic Wardrobe Stylist

Photograph your clothes once. Atelier removes backgrounds, embeds each item with CLIP, extracts attributes, scores outfit compatibility, and builds outfits for the weather and the occasion.

## Quick start (development)
```
docker compose up -d                       # postgres, redis, qdrant, minio (+ its bucket), ai-service
cp .env.example backend/.env               # the backend and the Prisma CLI read backend/.env. Add ANTHROPIC_API_KEY and OPENWEATHER_API_KEY for AI text and weather (both optional)
cd backend  && npm ci && npx prisma migrate deploy && npm run start:dev     # http://localhost:4000/api/v1
cd frontend && npm ci && npm run dev                                         # http://localhost:3000
```
