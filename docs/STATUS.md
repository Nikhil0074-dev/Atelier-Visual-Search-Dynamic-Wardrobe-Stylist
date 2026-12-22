# Project status (2026-12-22)

## What is built
| Area | What it does |
|---|---|
| Accounts | Register, sign in, rotating refresh tokens, password reset by email, data export, account deletion |
| Wardrobe | Photo upload, background removal, splitting one photo of several garments into separate items, measured color, CLIP embedding in Qdrant, AI attribute extraction, manual attribute edits, manual crop of a bad cutout, masonry gallery with filters |
| Search | Text, visual and hybrid search; "Do I already own this?" duplicate check |
| Outfits | Rule-based compatibility (CIELAB color, pattern, formality, style, material, silhouette), beam search, safe / bold / weather-optimized, occasion rules, explanations, builder with live scores, compatibility heatmap |
| Weather | OpenWeather with Redis cache, stale-data handling and manual entry |
| Everyday | Wear logging, laundry and availability, capsule packing, outfit photo journal, insights (cost per wear, gaps, palette, unused), notifications, private expiring share links with anonymous friend feedback |
| Intelligence | Learned taste and repetition avoidance (with controls), stylist chat grounded in your wardrobe |
| Platform | Security hardening, Docker and nginx deployment files, CI workflow, 75 documented endpoints, 4 database migrations |

## How it was checked (and what that does not prove)
| Check | Result |
|---|---|
| Backend unit tests (15 suites) and type checks, backend and frontend | pass |
| Frontend production build, `npm ci` from lockfiles | pass |
| AI service tests (8) | pass |
| Live backend against real PostgreSQL, Redis, Qdrant, S3 API and the real image pipeline: isolation test, a 32-step flow test, a 4-step photo-splitting test and a 14-step Claude-integration test (against a fake Anthropic API) | pass |
| Real browser against the real backend, about 15 stages of the UI | pass |
| Migrations rebuild an identical schema from scratch | pass |

Run in a sandbox with synthetic garment photos, **a stand-in for CLIP** (the weights could not be downloaded), and **no Anthropic or OpenWeather keys** (the fallbacks ran instead).
**Partly verified:** the Anthropic integration was run against a strict local fake (`npm run test:llm`, 14 steps): it proves the request format matches the documented API, the retries and guards work, and failures degrade gracefully. It cannot show how well the real models read clothes or write.
**Not verified:** real CLIP and therefore real search quality, the real Anthropic models' output quality and model-name availability on your account (`npm run doctor` checks the names), OpenWeather, real email delivery, the Docker image builds, performance under load, real clothing photos, and mobile browsers beyond a 390 px headless viewport.
Everything was last rerun on 2026-12-22 (after a sandbox reset on 2026-12-16 the environment was rebuilt and all of it passed again on 2026-12-17): 14 unit suites, type checks against a real generated Prisma client, 6 AI-service tests, the isolation test, the 32-step flow test, and all 18 browser stages (in four batches, because the machine had one CPU), with no console errors and no failed requests.

## Not built
Calendar integration (needs your Google/Microsoft OAuth credentials), stylist workspaces and roles, offline mode, voice, product-URL and barcode import, PostHog/OpenTelemetry.

## First run on your machine
1. `docker compose up -d`, then follow the Quick start in the README.
2. Check your setup: `cd backend && npm run doctor` (Postgres, migrations, Redis, Qdrant, storage, CLIP loading, and any API keys or SMTP you configured, with a fix for each failure). Then prove the pipeline: `python test/e2e/make_fixtures.py ./fixtures && FIXTURES=./fixtures npm run test:flow` (32 steps; needs no API keys).
3. Upload 10 to 20 real photos and check cutouts and attributes. Fix wrong ones with the edit form and "Fix the cutout".
4. Calibrate duplicate detection with `ai-service/scripts/calibrate_threshold.py` on pairs of your own photos, and adjust `DUPLICATE_THRESHOLD` and `SIMILAR_THRESHOLD`.
5. Add your Anthropic key to see AI attribute extraction and nicer explanations.
If something fails, `docs/TESTING.md` says what each test covers and `docs/LIMITATIONS.md` lists known weak spots.
