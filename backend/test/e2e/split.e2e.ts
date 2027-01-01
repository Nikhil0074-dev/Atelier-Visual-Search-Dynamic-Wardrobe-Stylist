/** One photo with two garments becomes two items. Needs the live stack and fixtures (multi.jpg comes from make_fixtures.py). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
const API = process.env.API_URL ?? 'http://localhost:4000/api/v1', FIX = process.env.FIXTURES ?? './fixtures';
async function call(path: string, o: { method?: string; token?: string; body?: unknown; file?: Buffer; name?: string } = {}) {
  const headers: Record<string, string> = o.token ? { Authorization: `Bearer ${o.token}` } : {}; let body: any;
  if (o.file) { const f = new FormData(); f.append('file', new Blob([new Uint8Array(o.file)]), o.name ?? 'a.jpg'); body = f; } else if (o.body) { body = JSON.stringify(o.body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(API + path, { method: o.method ?? 'GET', headers, body }); return { status: r.status, json: (await r.json().catch(() => null)) as any };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)); let n = 0; const step = (s: string) => console.log(`${String(++n).padStart(2)} ok  ${s}`);
const settled = async (token: string, count: number) => { let items: any[] = []; for (let i = 0; i < 80; i++) { items = (await call('/items?limit=50', { token })).json.items; if (items.length === count && items.every((x) => !['queued', 'processing'].includes(x.processingStatus))) return items; await sleep(2000); } throw new Error(`items never settled at ${count}: ${JSON.stringify(items.map((x) => [x.name, x.processingStatus]))}`); };
const width = async (id: string, token: string) => { const d = (await call(`/items/${id}`, { token })).json; return Buffer.from(await (await fetch(d.processedUrl)).arrayBuffer()).readUInt32BE(16); };

(async () => {
  const mk = async (name: string) => (await call('/auth/register', { method: 'POST', body: { email: `${name}-${Date.now()}@test.example`, password: 'a-long-test-password', name } })).json.accessToken;
  const token = await mk('split'), other = await mk('other');
  const up = await call('/items/upload', { method: 'POST', token, file: fs.readFileSync(`${FIX}/multi.jpg`), name: 'rack.jpg' }); assert.equal(up.json.status, 'queued');
  const [whole] = await settled(token, 1); const wholeW = await width(whole.id, token); step(`uploaded a photo with two garments as one item (cutout ${wholeW}px wide)`);
  await call(`/items/${whole.id}`, { method: 'PATCH', token, body: { name: 'my left piece', category: 'top' } });

  assert.equal((await call(`/items/${whole.id}/split`, { method: 'POST', token: other })).status, 404, "another user cannot split your photo");
  const sp = await call(`/items/${whole.id}/split`, { method: 'POST', token }); assert.equal(sp.status, 202, JSON.stringify(sp.json)); assert.equal(sp.json.pieces, 2); assert.equal(sp.json.items.length, 2);
  const items = await settled(token, 2); assert.ok(items.every((x) => x.processingStatus === 'processed' && x.imageUrl), JSON.stringify(items.map((x) => [x.name, x.processingStatus, x.processingNote])));
  const names = items.map((x) => x.name).sort(); assert.deepEqual(names, ['my left piece', 'piece 2 of my left piece'].sort(), 'the original keeps your edits; the new piece is named after the item it came from');
  for (const x of items) assert.ok((await width(x.id, token)) < wholeW * 0.75, 'each piece is a narrower cutout than the whole photo'); step('split into two items, each processed on its own; your edits to the original are kept');

  assert.equal((await call(`/items/${whole.id}/split`, { method: 'POST', token })).status, 400, 'a single garment cannot be split'); step('a photo with one garment is refused');
  const solo = await call('/items/upload', { method: 'POST', token: other, file: fs.readFileSync(`${FIX}/top-navy.png`), name: 'solo.png' }); assert.equal(solo.json.status, 'queued');
  const [one] = await settled(other, 1); const r = await call(`/items/${one.id}/split`, { method: 'POST', token: other }); assert.equal(r.status, 400); assert.match(r.json.message, /Only one item/); step('a plain single-item photo reports "Only one item"');
  console.log(`\nsplit tests passed (${n} steps)`);
})().catch((e) => { console.error('\nFAILED at step', n + 1, '\n', e.message ?? e); process.exit(1); });
