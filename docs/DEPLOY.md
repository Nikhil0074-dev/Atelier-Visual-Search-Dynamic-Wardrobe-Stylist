# Deployment

1. Create S3 bucket (private). Create an IAM user limited to that bucket. Leave `S3_ENDPOINT` empty.
2. The initial migration is included in `backend/prisma/migrations` and the container applies it with `prisma migrate deploy`. When you change the schema later, run `npx prisma migrate dev --name <change>` and commit the new folder.
3. `cp .env.prod.example .env` and fill every value. `JWT_SECRET`: `openssl rand -hex 32`. The backend refuses to start in production with a weak secret or missing `WEB_ORIGIN`.
4. Configure bucket CORS to allow GET from your site origin (images load from signed URLs). Set `PUBLIC_S3_ORIGIN` to the bucket's origin so the CSP allows it.
5. `docker compose -f docker-compose.prod.yml --env-file .env up -d --build`.
6. Terminate TLS in front of nginx (load balancer or CDN). Check `GET /api/v1/health/ready`.
7. Backups: `pg_dump` the database and snapshot the Qdrant volume; S3 versioning covers images. Test a restore before you need it.

Sizing: the AI service is the heavy part (CLIP ViT-L/14 + segmentation). CPU works for a handful of photos; use a GPU host or a smaller CLIP model (`CLIP_MODEL`, with a fresh Qdrant collection) for real traffic. Changing the model changes the vector dimension: the backend refuses to write into a collection of a different size.
