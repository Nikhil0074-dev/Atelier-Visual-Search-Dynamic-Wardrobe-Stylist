import 'reflect-metadata';
import assert from 'node:assert/strict';
import * as bcrypt from 'bcrypt';
import { PasswordResetService } from './password-reset.service';
import { hashToken, isUsable } from './reset';

// In-memory stand-in for the few Prisma calls the service makes.
function fake() {
  const db = { users: [{ id: 'u1', email: 'a@x.com', status: 'active', passwordHash: 'old' }, { id: 'u2', email: 'off@x.com', status: 'disabled', passwordHash: 'old' }] as any[],
    resets: [] as any[], tokens: [{ id: 't1', userId: 'u1', revokedAt: null }, { id: 't2', userId: 'u1', revokedAt: null }] as any[], audits: [] as any[], mails: [] as any[] };
  const match = (r: any, w: any) => Object.entries(w).every(([k, v]: any) => v && typeof v === 'object' && 'gt' in v ? r[k] > v.gt : r[k] === v);
  const prisma: any = {
    user: { findUnique: async ({ where }: any) => db.users.find((u) => u.email === where.email) ?? null, update: async ({ where, data }: any) => Object.assign(db.users.find((u) => u.id === where.id), data) },
    passwordReset: {
      findFirst: async ({ where }: any) => db.resets.find((r) => match(r, where)) ?? null, findUnique: async ({ where }: any) => db.resets.find((r) => r.tokenHash === where.tokenHash) ?? null,
      deleteMany: async ({ where }: any) => { db.resets = db.resets.filter((r) => !match(r, where)); }, create: async ({ data }: any) => { db.resets.push({ ...data, createdAt: new Date(), usedAt: null }); },
      updateMany: async ({ where, data }: any) => { const rs = db.resets.filter((r) => r.usedAt === null && (!where.id || r.id === where.id || r.tokenHash)); const t = rs.filter((r) => r.tokenHash === where.tokenHash || r.id === where.id); t.forEach((r) => Object.assign(r, data)); return { count: t.length }; },
    },
    refreshToken: { updateMany: async ({ where, data }: any) => { db.tokens.filter((t) => t.userId === where.userId && t.revokedAt === null).forEach((t) => Object.assign(t, data)); } },
    auditLog: { create: async ({ data }: any) => { db.audits.push(data); } },
    $transaction: async (fn: any) => fn(prisma),
  };
  const mailer: any = { send: async (to: string, subject: string, text: string) => { db.mails.push({ to, subject, text }); } };
  return { db, svc: new PasswordResetService(prisma, mailer) };
}
const tokenOf = (db: any) => /token=([a-f0-9]+)/.exec(db.mails.at(-1).text)![1];
const tick = () => new Promise((r) => setTimeout(r, 5));

(async () => {
  let { db, svc } = fake();
  await svc.request('nobody@x.com'); await svc.request('off@x.com'); await tick();
  assert.equal(db.mails.length, 0, 'no email for unknown or disabled accounts, and no error either');

  await svc.request('A@X.com'); await tick();
  assert.equal(db.mails.length, 1); assert.equal(db.mails[0].to, 'a@x.com');
  const token = tokenOf(db);
  assert.equal(db.resets[0].tokenHash, hashToken(token)); assert.notEqual(db.resets[0].tokenHash, token, 'only the hash is stored');
  await svc.request('a@x.com'); await tick();
  assert.equal(db.mails.length, 1, 'cooldown blocks a second email within a minute');

  await assert.rejects(svc.reset('f'.repeat(64), 'a-brand-new-password'), /invalid or has expired/);
  await svc.reset(token, 'a-brand-new-password');
  assert.ok(await bcrypt.compare('a-brand-new-password', db.users[0].passwordHash), 'password changed');
  assert.ok(db.tokens.every((t) => t.revokedAt), 'all sessions are signed out');
  assert.equal(db.audits.at(-1).action, 'password.reset');
  await assert.rejects(svc.reset(token, 'another-new-password-1'), /invalid or has expired/, 'a link works once');

  ({ db, svc } = fake());
  await svc.request('a@x.com'); await tick();
  db.resets[0].expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(svc.reset(tokenOf(db), 'a-brand-new-password'), /invalid or has expired/, 'expired links are rejected');
  assert.equal(isUsable({ expiresAt: new Date(Date.now() + 1000), usedAt: null }), true);
  assert.equal(isUsable({ expiresAt: new Date(Date.now() + 1000), usedAt: new Date() }), false);
  console.log('password reset tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
