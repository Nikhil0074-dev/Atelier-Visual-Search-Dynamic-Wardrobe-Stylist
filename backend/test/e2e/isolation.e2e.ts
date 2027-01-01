/** Runs against a live stack: `npm run test:e2e` with the backend, Postgres, Redis, MinIO and AI service up. */
import assert from 'node:assert/strict';
const API = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function call(path: string, o: { method?: string; token?: string; body?: unknown; file?: Buffer; name?: string } = {}) {
  const headers: Record<string, string> = o.token ? { Authorization: `Bearer ${o.token}` } : {};
  let body: any;
  if (o.file) { const f = new FormData(); f.append('file', new Blob([new Uint8Array(o.file)]), o.name ?? 'a.png'); body = f; }
  else if (o.body) { body = JSON.stringify(o.body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(API + path, { method: o.method ?? 'GET', headers, body });
  return { status: r.status, json: await r.json().catch(() => null) as any };
}
const stamp = Date.now(), pw = 'a-long-test-password';
const reg = async (n: string) => (await call('/auth/register', { method: 'POST', body: { email: `${n}-${stamp}@test.example`, password: pw, name: n } })).json;
const png = (n: number) => Buffer.concat([PNG, Buffer.alloc(n, 1)]); // distinct bytes, still a PNG signature

(async () => {
  assert.equal((await call('/items')).status, 401, 'unauthenticated is rejected');
  assert.equal((await call('/auth/register', { method: 'POST', body: { email: `w-${stamp}@t.example`, password: 'short', name: 'W' } })).status, 400, 'weak password rejected');
  const a = await reg('alice'), b = await reg('bob');
  assert.ok(a.accessToken && b.accessToken);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: `alice-${stamp}@test.example`, password: 'wrong-password-x' } })).status, 401);

  const up1 = await call('/items/upload', { method: 'POST', token: a.accessToken, file: png(1) }), up2 = await call('/items/upload', { method: 'POST', token: a.accessToken, file: png(2) });
  assert.equal(up1.json.status, 'queued'); const [i1, i2] = [up1.json.itemId, up2.json.itemId];
  assert.equal((await call('/items/upload', { method: 'POST', token: a.accessToken, file: png(1) })).json.status, 'duplicate', 'same bytes are deduplicated');
  assert.equal((await call('/items/upload', { method: 'POST', token: a.accessToken, file: Buffer.from('not an image at all'), name: 'x.png' })).json.status, 'rejected', 'file signature is checked, not the extension');

  assert.equal((await call('/items', { token: a.accessToken })).json.total, 2);
  assert.equal((await call('/items', { token: b.accessToken })).json.total, 0, "Bob cannot see Alice's items");
  for (const [m, body] of [['GET', undefined], ['PATCH', { name: 'x' }], ['DELETE', undefined]] as const)
    assert.equal((await call(`/items/${i1}`, { method: m, token: b.accessToken, body })).status, 404, `Bob ${m} on Alice's item is 404`);
  assert.equal((await call(`/items/${i1}/recrop`, { method: 'POST', token: b.accessToken, body: { x: 0, y: 0, w: 1, h: 1 } })).status, 404, "Bob cannot re-cut Alice's photo");
  assert.equal((await call('/outfits/score', { method: 'POST', token: b.accessToken, body: { itemIds: [i1] } })).status, 404, "scoring Alice's item is 404");
  assert.ok([400, 404].includes((await call('/outfits', { method: 'POST', token: b.accessToken, body: { itemIds: [i1, i2], type: 'manual' } })).status), "saving an outfit with Alice's items fails");

  const je = await call('/journal', { method: 'POST', token: a.accessToken, body: { itemIds: [i1, i2], note: 'private' } }); assert.equal(je.status, 201, JSON.stringify(je.json));
  assert.equal((await call('/journal', { token: b.accessToken })).json.entries.length, 0, "Bob cannot see Alice's journal");
  assert.equal((await call(`/journal/${je.json.id}`, { method: 'PATCH', token: b.accessToken, body: { rating: 1 } })).status, 404);
  assert.equal((await call(`/journal/${je.json.id}`, { method: 'DELETE', token: b.accessToken })).status, 404);
  assert.equal((await call('/journal', { method: 'POST', token: b.accessToken, body: { itemIds: [i1] } })).status, 404, "Bob cannot log Alice's items");

  const so = await call('/outfits', { method: 'POST', token: a.accessToken, body: { itemIds: [i1, i2], type: 'manual' } }); assert.equal(so.status, 201, JSON.stringify(so.json));
  assert.equal((await call(`/outfits/${so.json.id}/share`, { method: 'POST', token: b.accessToken, body: {} })).status, 404, "Bob cannot share Alice's outfit");
  const sh = await call(`/outfits/${so.json.id}/share`, { method: 'POST', token: a.accessToken, body: {} }); assert.equal(sh.status, 201);
  assert.equal((await call('/shares', { token: b.accessToken })).json.length, 0); assert.equal((await call(`/shares/${sh.json.id}`, { method: 'DELETE', token: b.accessToken })).status, 404, "Bob cannot revoke Alice's link");
  assert.equal((await call(`/shares/${sh.json.id}/feedback`, { token: b.accessToken })).status, 404, "Bob cannot read feedback on Alice's link");

  const r1 = await call('/auth/refresh', { method: 'POST', body: { refreshToken: a.refreshToken } });
  assert.equal(r1.status, 200); assert.equal((await call('/auth/refresh', { method: 'POST', body: { refreshToken: a.refreshToken } })).status, 401, 'refresh tokens are single use');

  const ex = await call('/account/export', { token: r1.json.accessToken });
  assert.equal(ex.status, 200); assert.equal(ex.json.workspaces[0].items.length, 2, 'export contains the data');
  assert.equal((await call('/account', { method: 'DELETE', token: r1.json.accessToken, body: { password: 'wrong' } })).status, 401);
  assert.equal((await call('/account', { method: 'DELETE', token: r1.json.accessToken, body: { password: pw } })).status, 200);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: `alice-${stamp}@test.example`, password: pw } })).status, 401, 'deleted account cannot sign in');
  console.log('e2e isolation tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
