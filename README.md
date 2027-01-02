# Atelier

Atelier is a digital wardrobe and outfit-styling application. Add photos of clothing to build a private, searchable wardrobe; discover similar items; generate and save outfits; and track wears, laundry, capsules, and outfit history.

> **Project status:** See [`docs/STATUS.md`](docs/STATUS.md) for the latest implementation and verification notes. Recommendation weights and image-similarity thresholds are starting points, not validated accuracy claims. Review [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) before relying on recommendations or image search.


## Features

### Wardrobe and image processing

- Upload clothing photos and organize items with editable attributes.
- Remove image backgrounds, create cutouts, and inspect or correct a crop.
- Split a photo containing multiple garments into separate items.
- Search using text, images, or a combination of both; check for duplicate items.
- Store item records in PostgreSQL, image vectors in Qdrant, and image files in S3-compatible object storage.

### Outfits and wardrobe tools

- Generate outfits using compatibility, occasion, and weather rules.
- Explore safe, bold, and weather-oriented suggestions, with scores and explanations.
- Build outfits, save favorites, and record what you wear.
- Create packing capsules, track laundry and item availability, and review outfit photos in a journal.
- Explore wardrobe insights such as cost per wear, unused items, palette, compatibility, and wardrobe gaps.
- Share outfits through expiring, revocable links and receive anonymous written feedback.
- Use stylist chat and taste personalization; personalization uses saved interactions and wear history to nudge ranking.

The application provides fallbacks for some optional integrations. For example, stylist explanations can use rules-based text when no model API key is configured. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the upload and recommendation flows.

## Architecture

```text
Browser
  └── Next.js frontend
       └── NestJS API
            ├── PostgreSQL   accounts, wardrobe records, outfits, and history
            ├── Redis        queues and weather cache
            ├── Qdrant       image embeddings and similarity search
            ├── S3 storage   original and processed images
            └── FastAPI AI service
                 └── segmentation, embeddings, and color analysis
```

In production, nginx routes browser traffic to the frontend and API. The production Compose stack expects an external S3-compatible object store; local development uses MinIO. The AI service performs image processing and model inference, while application rules determine outfit scores. An LLM may phrase explanations or provide optional attributes, but does not write application records.

## Requirements

- Docker Engine and Docker Compose for local PostgreSQL, Redis, Qdrant, MinIO, and the AI service.
- Node.js and npm for the NestJS backend and Next.js frontend.
- Python and pip only if running the AI-service checks directly on the host.
- Network access for initial container image and model downloads.

The first AI-service startup downloads model weights. Downloads are cached in named Docker volumes. Model inference can use significant CPU and memory; production sizing should be tested with your image volume and traffic.

## Run locally

Commands below assume PowerShell and start at the repository root unless a step says otherwise. Use separate terminal windows for the long-running services.

### 1. Start local dependencies

```powershell
docker compose up --pull always -d
```

The development Compose file starts PostgreSQL, Redis, Qdrant, MinIO, a MinIO bucket initializer, and the AI service. Its local service ports are:

| Service | Local address |
|---|---|
| PostgreSQL | `localhost:5432` |
| Redis | `localhost:6379` |
| Qdrant | `http://localhost:6333` |
| MinIO API | `http://localhost:9000` |
| MinIO console | `http://localhost:9001` |
| AI service | `http://localhost:8000` |

The development Compose file uses local credentials intended for development. Do not reuse them in production.

### 2. Configure the backend

Create the backend environment file from the root example:

```powershell
Copy-Item .env.example backend/.env
```

Open `backend/.env` and review the values. The example config points to services on the host, including PostgreSQL, Redis, Qdrant, the AI service, and MinIO. Set a strong, unique `JWT_SECRET`; the example value is a placeholder. `ANTHROPIC_API_KEY`, `OPENWEATHER_API_KEY`, and `SMTP_URL` are optional for local development, but their integrations need appropriate credentials and configuration.

### 3. Install and start the API

```powershell
cd backend
npm ci
npx prisma migrate deploy
npm run start:dev
```

The API base URL is `http://localhost:4000/api/v1`. Keep this terminal open while using the app. Run `npm run doctor` from `backend/` to check required configuration and service connections.

### 4. Install and start the web app

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:3000`. The frontend's local API URL is configured by `NEXT_PUBLIC_API_URL`; check the environment examples and frontend configuration if you change local ports or origins.

### 5. Stop local services

Stop the Compose services from the repository root:

```powershell
docker compose down
```

This stops and removes the containers and Compose network. Named volumes remain unless explicitly removed, so the local database and stored objects persist across normal `down`/`up` cycles.

## Configuration

Environment examples are provided at the repository root:

- `.env.example` for local backend settings.
- `.env.prod.example` for production settings and Compose interpolation.

Important settings include:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection used by the backend |
| `JWT_SECRET` | Signing secret for authentication tokens; use a strong secret outside local development |
| `QDRANT_URL` | Qdrant endpoint for vector search |
| `AI_SERVICE_URL` | FastAPI image-processing endpoint |
| `S3_BUCKET`, `S3_REGION` | Object-storage bucket and region |
| `S3_ENDPOINT` | S3-compatible endpoint; set to the local MinIO endpoint for development, empty for standard AWS S3 |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Object-storage credentials |
| `WEB_ORIGIN` | Website origin used for CORS and generated links |
| `NEXT_PUBLIC_API_URL` | Frontend API base URL |
| `ANTHROPIC_API_KEY` | Optional model API access for vision and stylist features |
| `OPENWEATHER_API_KEY` | Optional weather integration |
| `SMTP_URL`, `MAIL_FROM` | Optional password-reset email delivery configuration |
| `CLIP_MODEL`, `CLIP_PRETRAINED` | Image-embedding model configuration; changing the model may require a new Qdrant collection |
| `DUPLICATE_THRESHOLD`, `SIMILAR_THRESHOLD` | Similarity thresholds that should be calibrated with your own data |

Do not commit real `.env` files, put passwords or API keys in source control, or bake secrets into container images. Use the production example as a template and replace every placeholder before deployment.

## Tests and diagnostics

Run each command from its service directory.

### Backend

```powershell
cd backend
npm run typecheck
npm test
npm run build
```

`npm test` runs the unit test files under `backend/src/`. The package also defines end-to-end scripts; these need the relevant application services running:

```powershell
npm run test:e2e
npm run test:flow
npm run test:split
npm run test:llm
```

See [`docs/TESTING.md`](docs/TESTING.md) for test setup and coverage. Some end-to-end tests require fixtures or a configured local fake model API.

### Frontend

```powershell
cd frontend
npx tsc --noEmit
npm run build
```

### AI service

```powershell
cd ai-service
python -m pytest -q
```

The Python dependencies are listed in `ai-service/requirements.txt`.

### Service health and API reference

Run the backend diagnostic after starting dependencies and configuring `backend/.env`:

```powershell
cd backend
npm run doctor
```

The diagnostic checks service connectivity and configuration; it is not a substitute for the unit or end-to-end tests. API routes are documented in [`docs/API.md`](docs/API.md), under the `/api/v1` prefix.

## Production deployment

The production Compose file builds the frontend, backend, and AI service; runs nginx; and provisions PostgreSQL, Redis, and Qdrant. It expects S3-compatible object storage to be configured externally rather than running MinIO in the production stack.

1. Create a private S3 bucket and credentials restricted to that bucket.
2. Copy `.env.prod.example` to `.env` and replace every placeholder. Provide the database URL, `POSTGRES_PASSWORD`, a strong `JWT_SECRET`, `WEB_ORIGIN`, `PUBLIC_API_URL`, `PUBLIC_S3_ORIGIN`, and S3 credentials/settings. Set optional integrations only when configured.
3. Configure the bucket's CORS policy to permit browser image requests from your website origin. Set `PUBLIC_S3_ORIGIN` to the origin used to serve the signed image URLs.
4. Start the stack from the repository root:

   ```powershell
   docker compose -f docker-compose.prod.yml --env-file .env up --pull always -d --build
   ```

5. Terminate TLS in front of nginx using your load balancer or CDN. The Compose nginx service publishes HTTP on port 80; TLS termination is not configured in this file.
6. Check the API readiness endpoint at `/api/v1/health/ready` through your deployed URL.
7. Set up backups for PostgreSQL and Qdrant and appropriate object-storage versioning. Test restoring backups before relying on them.

Review [`docs/DEPLOY.md`](docs/DEPLOY.md) for migration, sizing, and operational details. Changing the embedding model can change vector dimensions; use a compatible, newly initialized Qdrant collection when switching dimensions.

## Security and privacy

The application includes authentication, workspace-scoped access checks, signed object URLs, input validation, and account export/deletion flows. Uploaded originals are processed without EXIF/GPS metadata in stored copies. Shared outfit links are intended to be revocable and time-limited.

Read [`docs/SECURITY.md`](docs/SECURITY.md) before deploying. Known caveats include browser-stored tokens, no multi-factor authentication, and no malware scanning of uploads. Keep the AI service private in production and protect all environment secrets.

## Repository map

| Path | Purpose |
|---|---|
| `frontend/` | Next.js application and UI routes |
| `backend/src/` | NestJS API modules, configuration, and unit tests |
| `backend/prisma/` | Prisma schema and database migrations |
| `backend/test/` | End-to-end tests and test fixtures/scripts |
| `ai-service/src/` | FastAPI image-processing implementation |
| `ai-service/tests/` | AI-service tests |
| `infrastructure/docker/` | Production Dockerfiles |
| `infrastructure/nginx/` | nginx configuration |
| `docker-compose.yml` | Local development dependencies and AI service |
| `docker-compose.prod.yml` | Production-style Compose stack |
| `docs/` | API, architecture, deployment, testing, accessibility, security, and project notes |

## More documentation

- [Project status and verification](docs/STATUS.md)
- [Architecture and data flows](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Testing guide](docs/TESTING.md)
- [Deployment guide](docs/DEPLOY.md)
- [Security notes](docs/SECURITY.md)
- [Known limitations](docs/LIMITATIONS.md)
- [Accessibility notes](docs/ACCESSIBILITY.md)
- [Personalization behavior](docs/PERSONALIZATION.md)
