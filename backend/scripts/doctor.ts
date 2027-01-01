/**
 * First-run diagnostics: `npm run doctor`. Checks every service the app needs and the optional keys, and says what to fix.
 * Exit code 1 if anything required fails. Optional features only warn.
 */
import 'dotenv/config';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Redis from 'ioredis';
import { validateEnv } from '../src/config';
import { anthropicMessagesUrl } from '../src/ai/anthropic';
import { PrismaService } from '../src/prisma/prisma.module';
import { StorageService } from '../src/storage/storage.module';

type Level = 'PASS' | 'WARN' | 'FAIL';
let failed = 0;
const out = (l: Level, name: string, msg: string, hint?: string) => { if (l === 'FAIL') failed++; console.log(`${l.padEnd(4)}  ${name.padEnd(12)} ${msg}${hint ? `\n      -> ${hint}` : ''}`); };
const HINTS: Record<string, string> = {
  postgres: 'start it with `docker compose up -d postgres` and check DATABASE_URL',
  redis: 'start it with `docker compose up -d redis` and check REDIS_URL',
  qdrant: 'start it with `docker compose up -d qdrant` and check QDRANT_URL',
  storage: 'check S3_ENDPOINT, S3_BUCKET and the AWS keys; with `docker compose` the MinIO bucket is atelier-wardrobe (a `minio-init` container creates it)',
  'ai-service': 'start it with `docker compose up -d ai-service` and check AI_SERVICE_URL; the first start downloads ~1.7 GB',
};
async function check(name: string, fn: () => Promise<[Level, string, string?]>) {
  const t = Date.now();
  try { const [l, m, h] = await fn(); out(l, name, `${m} (${Date.now() - t} ms)`, h); }
  catch (e: any) { out('FAIL', name, String(e?.message ?? e).split('\n')[0].slice(0, 160), HINTS[name] ?? `is ${name} running and configured in backend/.env?`); }
}
const env = process.env, ai = env.AI_SERVICE_URL ?? 'http://localhost:8000', qd = env.QDRANT_URL ?? 'http://localhost:6333';
const get = (url: string, ms = 8000, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(ms) });

(async () => {
  console.log('Atelier doctor\n');
  await check('config', async () => {
    const errs = validateEnv(env); if (errs.length) return ['FAIL', errs.join('; '), 'copy .env.example to backend/.env and fill it in'];
    return env.JWT_SECRET!.length < 32 || /change-?me/i.test(env.JWT_SECRET!) ? ['WARN', 'JWT_SECRET is weak (fine for development)', 'use `openssl rand -hex 32` before deploying'] : ['PASS', 'required settings present'];
  });
  await check('postgres', async () => {
    const db = new PrismaService(); await db.$connect();
    try {
      await db.$queryRaw`SELECT 1`;
      const t: any[] = await db.$queryRaw`SELECT to_regclass('"User"')::text AS u, to_regclass('"Share"')::text AS s, to_regclass('"_prisma_migrations"')::text AS m`;
      if (!t[0].u || !t[0].s) return ['FAIL', 'connected, but the tables are missing', 'run `npx prisma migrate deploy` in backend/'];
      const dir = join(__dirname, '../prisma/migrations'), want = existsSync(dir) ? readdirSync(dir).filter((d) => !d.includes('.')).length : 0;
      if (t[0].m) { const n: any[] = await db.$queryRaw`SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`; if (n[0].n < want) return ['FAIL', `${n[0].n} of ${want} migrations applied`, 'run `npx prisma migrate deploy`']; return ['PASS', `connected, all ${want} migrations applied`]; }
      return ['WARN', 'connected and tables exist, but not created by `prisma migrate`', 'future `migrate deploy` runs may fail; prefer `npx prisma migrate deploy` on a fresh database'];
    } finally { await db.$disconnect(); }
  });
  await check('redis', async () => { const r = new Redis(env.REDIS_URL ?? 'redis://localhost:6379', { lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 4000 }); try { await r.connect(); await r.ping(); return ['PASS', 'PING ok']; } finally { r.disconnect(); } });
  let dim: number | undefined;
  await check('qdrant', async () => {
    const h = env.QDRANT_API_KEY ? { 'api-key': env.QDRANT_API_KEY } : undefined, r = await get(`${qd}/collections/wardrobe_items`, 8000, { headers: h });
    if (r.status === 404) return ['PASS', 'reachable, no collection yet (created on the first upload)'];
    if (!r.ok) return ['FAIL', `HTTP ${r.status}`, 'check QDRANT_URL and QDRANT_API_KEY'];
    dim = (await r.json()).result?.config?.params?.vectors?.size; return ['PASS', `collection exists, ${dim}-dimensional vectors`];
  });
  await check('storage', async () => {
    const s = new StorageService(), key = `doctor/${Date.now()}.txt`; await s.put(key, Buffer.from('ok'), 'text/plain');
    const back = (await s.get(key)).toString(); await s.remove(key); return back === 'ok' ? ['PASS', `bucket ${env.S3_BUCKET} writable and readable`] : ['FAIL', 'read back a different value'];
  });
  await check('ai-service', async () => {
    const h = await get(`${ai}/health`); if (!h.ok) return ['FAIL', `HTTP ${h.status}`, 'start it: `docker compose up -d ai-service`'];
    const r = await get(`${ai}/embed/info`, 240_000); // the first call downloads the CLIP weights (about 1.7 GB)
    if (!r.ok) return ['FAIL', `service is up, but the CLIP model could not load (HTTP ${r.status})`, 'check `docker compose logs ai-service`; the first start downloads ~1.7 GB from Hugging Face'];
    const i = await r.json(); if (dim && dim !== i.dimension) return ['FAIL', `model is ${i.dimension}-dimensional but the Qdrant collection is ${dim}`, 'delete the wardrobe_items collection and re-upload, or switch back to the original CLIP_MODEL'];
    return ['PASS', `${i.model} (${i.pretrained}), ${i.dimension}-dimensional embeddings`];
  });
  if (env.ANTHROPIC_API_KEY) for (const [label, model] of [['vision', env.VISION_MODEL ?? 'claude-sonnet-5-5'], ['explain', env.EXPLAIN_MODEL ?? 'claude-haiku-5-5'], ['stylist', env.STYLIST_MODEL ?? 'claude-sonnet-5-5']])
    await check(`claude:${label}`, async () => {
      const r = await get(anthropicMessagesUrl(), 20_000, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: 'user', content: 'Reply with OK' }] }) });
      if (r.ok) return ['PASS', `${model} answers`];
      const m = (await r.json().catch(() => ({})))?.error?.message ?? ''; return ['FAIL', `${model}: HTTP ${r.status} ${m}`.slice(0, 150), r.status === 401 ? 'the API key is wrong' : r.status === 404 ? 'that model name is not available to your account: change it in .env' : undefined];
    });
  else out('WARN', 'claude', 'ANTHROPIC_API_KEY not set', 'item attributes will need manual entry and explanations use rule-based text');
  if (env.OPENWEATHER_API_KEY) {
    await check('openweather', async () => {
      const g = await get(`https://api.openweathermap.org/geo/1.0/direct?q=London&limit=1&appid=${env.OPENWEATHER_API_KEY}`); if (!g.ok) return ['FAIL', `geocoding HTTP ${g.status}`, 'the API key is wrong or not yet active (new keys can take a couple of hours)'];
      const o = await get(`https://api.openweathermap.org/data/3.0/onecall?lat=51.5&lon=-0.12&exclude=minutely,hourly,daily,alerts&appid=${env.OPENWEATHER_API_KEY}`);
      return o.ok ? ['PASS', 'geocoding and One Call 3.0 work'] : ['WARN', `geocoding works but One Call 3.0 returned HTTP ${o.status}`, 'subscribe to "One Call by Call" in your OpenWeather account; until then use manual weather entry'];
    });
  } else out('WARN', 'openweather', 'OPENWEATHER_API_KEY not set', 'weather can still be entered by hand');
  if (env.SMTP_URL) await check('smtp', async () => { const nm = await import('nodemailer'); await nm.createTransport(env.SMTP_URL!).verify(); return ['PASS', 'SMTP login works']; });
  else out('WARN', 'smtp', 'SMTP_URL not set', 'password reset links are printed in the backend log (development only)');
  console.log(failed ? `\n${failed} required check${failed > 1 ? 's' : ''} failed.` : '\nAll required checks passed. Next: npm run test:flow');
  process.exit(failed ? 1 : 0);
})();
