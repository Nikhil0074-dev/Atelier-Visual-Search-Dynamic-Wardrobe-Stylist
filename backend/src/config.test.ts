import assert from 'node:assert/strict';
import { validateEnv } from './config';
const good = { DATABASE_URL: 'x', REDIS_URL: 'x', JWT_SECRET: 'a'.repeat(40), QDRANT_URL: 'x', AI_SERVICE_URL: 'x', S3_BUCKET: 'b', WEB_ORIGIN: 'https://a.example' };
assert.deepEqual(validateEnv({ ...good, NODE_ENV: 'production' }), []);
assert.ok(validateEnv({}).length >= 6);
assert.ok(validateEnv({ ...good, NODE_ENV: 'production', JWT_SECRET: 'change-me' }).some((e) => /JWT_SECRET/.test(e)));
assert.ok(validateEnv({ ...good, NODE_ENV: 'production', WEB_ORIGIN: undefined }).some((e) => /WEB_ORIGIN/.test(e)));
assert.deepEqual(validateEnv({ ...good, JWT_SECRET: 'change-me' }), [], 'weak secrets only warn outside production');
console.log('config tests passed');
