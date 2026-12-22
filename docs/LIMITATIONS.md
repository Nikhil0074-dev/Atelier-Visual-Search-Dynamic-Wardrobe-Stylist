# Limitations and honest status

**What has and has not been run.** On 2026-12-13 the backend was built and run against a real PostgreSQL 16, Redis, Qdrant 1.12 and an S3-compatible store, with the real FastAPI service (rembg segmentation, OpenCV, k-means color), and `backend/test/e2e/isolation.e2e.ts` plus `flow.e2e.ts` (32 steps: upload, background removal, indexing, attribute edits, search, duplicate check, outfit generation, saving, wear logs, laundry, capsule, personalization, notifications, stylist, password reset, export) passed. The frontend production build also succeeds.
Not verified: real CLIP (the run used a stand-in embedding because the weights could not be downloaded, so search *quality* is unknown), the real Anthropic models (the integration code is tested against a strict fake, not the live API), OpenWeather, real SMTP delivery, the Docker image builds, and anything under load. A real browser against the real backend was run once (13 UI stages, see `docs/SCREENSHOTS.md`) but only with the synthetic photos and stand-in embeddings. Expect a smaller debugging session than a blind first run, not none.

**Uncalibrated numbers.** Duplicate thresholds (0.90 / 0.80), compatibility weights (25/15/20/20/10/10), neutral-color rules, the beam widths and the weather thresholds are starting points. The brief asks for labeled evaluation; none has been done.

**Fashion judgment is rule-based.** Color harmony and style adjacency encode common conventions, not taste. Material, brand and fit from a photo are estimates and are labeled as such.

**Not built from the original brief:** stylist workspaces and roles, calendar integration, offline mode, voice, product-URL and barcode import, PostHog/OpenTelemetry (Sentry hook only).

**Password reset needs email.** Set `SMTP_URL` and `MAIL_FROM`. Without them, development prints the link in the backend log and production sends nothing. Email delivery itself (SPF/DKIM, deliverability) is not tested.

**Personalization is simple.** Taste is a smoothed per-item, per-color and per-style affinity with a 90-day half-life, blended in at 15% of an outfit's ranking, and repetition avoidance uses wear logs. It is untested on real users, the weights are guesses, and it only nudges ranking, it does not learn compatibility rules.

**Laundry thresholds are guesses.** Wash-after-N-wears defaults (tops 2, bottoms 5, outerwear 20, doubled for wool, denim, leather or dry-clean items; shoes and accessories never) are starting points. Care depends on the fabric, the activity and the care label; set per-item values. The app suggests, you decide: nothing moves to the laundry automatically, and it does not read care labels from photos.

**Notifications are in-app only.** There is no push or email. Two kinds exist (worth washing, long-unworn items), generated when you open the app and capped at one per week or month. Weather alerts such as "rain tomorrow" need a saved location per user and are not built.

**Journal limits.** Photos must be JPEG, PNG or WebP (iPhone HEIC needs converting); they are stored without metadata but faces are not blurred; the worn pieces are ticked by you, not recognized from the photo.

**Heatmap scope.** It scores only categories that can be worn together, covers the 40 most recently added items, and judges an item only when at least 3 partner pieces exist. "Strong" (75+) is a starting threshold, like the other scores.

**Manual crop.** "Fix the cutout" uses four trim sliders (keyboard friendly) rather than drawing a box, re-cuts only inside the chosen area, and needs at least 256 px on the short side. A crop that finds no clear garment is refused and the previous cutout is kept. It does not fix a photo with several garments in it beyond letting you crop to one.

**Splitting a photo.** "Split a photo with several items" finds garments as separate shapes after background removal (up to 8, each at least 3% of the photo). Garments that touch or overlap are treated as one, and a very busy photo can be mis-split. Each piece keeps only its own region as its original photo, so the whole photo is not kept. You still review each piece's attributes.

**Friend feedback is anonymous and only lightly protected.** A viewer's identity is a random id kept in their browser, so a determined person can vote several times from different browsers; the limits are 20 voters per link and 60 submissions per hour per IP. Comments are plain text (never rendered as HTML, links are not clickable) but are not moderated or filtered. Only the owner can read them.

**Operational:** the three-hour stale-weather cutoff, 10-minute weather cache, 50-result vector candidate limit and capsule seed limits are fixed constants. Wear counts are only recorded through saved outfits.
