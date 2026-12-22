# Security

## Implemented
- **Auth:** bcrypt (cost 12), 15-minute JWT access tokens, single-use rotating refresh tokens stored as SHA-256 hashes, rate limits (5 registrations and 10 logins per minute per IP; 60 requests per minute globally).
- **Password reset:** 256-bit random single-use links that expire in 30 minutes, only the SHA-256 hash is stored, the response never reveals whether an email has an account, one email per minute per account, only the newest link works, and a successful reset signs the user out everywhere. Links are emailed through `SMTP_URL`.
- **Share links:** an outfit can be shared by a random 256-bit link that expires in 1 to 30 days and can be revoked at any time. Only the link's hash is stored. The public page returns item names, colors, cutout images, the explanation and scores, never prices, brands, names, emails, ids, original photos or wear history. Unknown, expired and revoked links return the identical 404. The page is `noindex`, `no-store` and `no-referrer`, and rate limited (30 per minute per IP). Feedback from link holders is anonymous, capped at 20 voters per link, rate limited, stored and shown as plain text, never exposed with voter ids, and readable only by the owner. Anyone holding a live link can view it and forward it: revoke it if it travels further than you meant.
- **Authorization:** every wardrobe route runs `JwtAuthGuard` then `WorkspaceGuard`, and every query is scoped by `workspaceId`. Qdrant searches always carry the workspace filter. `backend/test/e2e/isolation.e2e.ts` checks cross-user access end to end.
- **Uploads:** 10 MB cap, file type from the file's signature (not the extension or client MIME type), content-hash dedupe, private bucket, 15-minute signed URLs. The stored original is re-encoded without EXIF/GPS metadata.
- **Input validation:** Zod or class-validator on every body; unknown fields rejected.
- **AI:** Claude calls can be pointed at a proxy with `ANTHROPIC_BASE_URL`.
- **AI (guards):** model output is schema-validated; stylist replies may only reference retrieved item ids and are rejected if they contain digits (no invented scores); user and wardrobe text is passed as data with an instruction to ignore embedded commands; the model never writes to the database.
- **Privacy:** private by default, `GET /account/export` (full JSON export), `DELETE /account` (password-confirmed; removes files, vectors and rows). No training on user photos.
- **Transport and headers:** helmet on the API, CSP + nosniff + frame denial on the frontend in production, `trust proxy` set so rate limits see real client IPs, config validation refuses weak secrets in production.
- **Logging:** one structured line per request (method, route, status, ms). Bodies, headers and tokens are never logged.

## Known gaps (be aware)
- Access and refresh tokens live in `localStorage`, so an XSS bug would expose them. The CSP reduces this but allows `'unsafe-inline'` scripts because Next.js needs it without a nonce setup. Moving to httpOnly cookies would need CSRF protection.
- No email verification, no MFA, no account lockout beyond rate limiting.
- No malware scanning of uploads (type and size checks only).
- No admin role or `/admin/*` endpoints; only `/health` and `/health/ready`.
- Image processing runs real model inference on user-supplied files: keep the AI service off the public network (the production compose file does).
- Dependencies were not audited here; run `npm audit` and `pip-audit` in CI.
