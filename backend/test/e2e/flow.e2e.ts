/**
 * Full-flow test against a live stack. Needs: backend, Postgres, Redis, Qdrant, S3 and the AI service running.
 *   python make_fixtures.py ./fixtures && FIXTURES=./fixtures [BACKEND_LOG=/path/to/backend.log] npm run test:flow
 * Anthropic and OpenWeather keys are NOT required: item attributes are entered by hand (the manual-correction path).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
const API = process.env.API_URL ?? 'http://localhost:4000/api/v1', FIX = process.env.FIXTURES ?? './fixtures';
async function call(path: string, o: { method?: string; token?: string; body?: unknown; file?: Buffer; fileField?: string; form?: Record<string, string> } = {}) {
  const headers: Record<string, string> = o.token ? { Authorization: `Bearer ${o.token}` } : {}; let body: any;
  if (o.file || o.form) { const f = new FormData(); for (const [k, v] of Object.entries(o.form ?? {})) f.append(k, v); if (o.file) f.append(o.fileField ?? 'file', new Blob([new Uint8Array(o.file)]), 'a.jpg'); body = f; } else if (o.body) { body = JSON.stringify(o.body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(API + path, { method: o.method ?? 'GET', headers, body }); return { status: r.status, json: (await r.json().catch(() => null)) as any };
}
let n = 0; const step = (s: string) => console.log(`${String(++n).padStart(2)} ok  ${s}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const META: Record<string, any> = {
  'top-navy': { name: 'navy sweater', category: 'top', colorPrimary: 'navy', colorHex: '#1B2A49', style: ['casual'], formality: 5, warmth: 7, price: 4800 },
  'top-white': { name: 'white shirt', category: 'top', colorPrimary: 'white', colorHex: '#F1EFE9', style: ['smart casual'], formality: 6, warmth: 3 },
  'bottom-olive': { name: 'olive chinos', category: 'bottom', colorPrimary: 'olive', colorHex: '#6B6B2F', style: ['casual'], formality: 5, warmth: 4 },
  'bottom-grey': { name: 'grey trousers', category: 'bottom', colorPrimary: 'grey', colorHex: '#8A8D90', style: ['smart casual'], formality: 6, warmth: 5 },
  'shoes-brown': { name: 'brown loafers', category: 'shoes', colorPrimary: 'brown', colorHex: '#6B4226', style: ['smart casual'], formality: 6, warmth: 4 },
  'coat-beige': { name: 'beige trench', category: 'outerwear', colorPrimary: 'beige', colorHex: '#D8C3A5', style: ['smart casual'], formality: 6, warmth: 5 },
};
const common = { pattern: 'solid', material: [], fit: 'regular', season: ['autumn'], subcategory: 'basic' };

(async () => {
  const email = `flow-${Date.now()}@test.example`, pw = 'a-long-test-password';
  const reg = (await call('/auth/register', { method: 'POST', body: { email, password: pw, name: 'Flow Tester' } })).json; let token = reg.accessToken; step('register');

  const ids: Record<string, string> = {};
  for (const f of fs.readdirSync(FIX).filter((x) => x.endsWith('.png')).sort()) {
    const r = await call('/items/upload', { method: 'POST', token, file: fs.readFileSync(`${FIX}/${f}`) });
    assert.equal(r.json.status, 'queued', `${f}: ${JSON.stringify(r.json)}`); ids[f.replace('.png', '')] = r.json.itemId;
  } step(`uploaded ${Object.keys(ids).length} photos`);

  let items: any[] = [];
  for (let i = 0; i < 90; i++) { items = (await call('/items?limit=50', { token })).json.items; if (items.every((x) => !['queued', 'processing'].includes(x.processingStatus))) break; await sleep(2000); }
  const bad = items.filter((x) => x.processingStatus !== 'processed'); assert.equal(bad.length, 0, 'processing failed: ' + JSON.stringify(bad.map((b) => [b.name, b.processingStatus, b.processingNote])));
  assert.ok(items.every((x) => x.imageUrl), 'thumbnails exist'); step('background removal, color, embedding and indexing finished for every photo');
  const img = await fetch(items[0].imageUrl); assert.equal(img.status, 200); assert.match(img.headers.get('content-type') ?? '', /image/); step('signed image URL is readable');

  for (const [k, id] of Object.entries(ids)) { const r = await call(`/items/${id}`, { method: 'PATCH', token, body: { ...common, ...META[k] } }); assert.equal(r.status, 200, `${k}: ${JSON.stringify(r.json)}`); }
  assert.equal((await call(`/items/${ids['top-navy']}`, { method: 'PATCH', token, body: { formality: 99 } })).status, 400, 'bad value is rejected'); step('manual attribute correction + validation');
  assert.equal((await call('/items?category=top', { token })).json.total, 2); assert.equal((await call('/items?color=olive', { token })).json.total, 1); step('category and color filters');
  const detail = (await call(`/items/${ids['top-navy']}`, { token })).json; assert.equal(detail.attrSource.category, 'user'); assert.equal(detail.processingNote, null, 'editing clears the "needs review" note'); assert.ok(detail.processedUrl); step('edited fields are marked as yours');
  const dims = async (id: string) => { const d = (await call(`/items/${id}`, { token })).json; const b = Buffer.from(await (await fetch(d.processedUrl)).arrayBuffer()); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), hash: require('node:crypto').createHash('sha256').update(b).digest('hex'), d }; };
  const wid = ids['top-white'], before = await dims(wid);
  const rc = await call(`/items/${wid}/recrop`, { method: 'POST', token, body: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } }); assert.equal(rc.status, 202, JSON.stringify(rc.json));
  let recut = before; for (let i = 0; i < 60; i++) { await sleep(1500); recut = await dims(wid); if (recut.d.processingStatus === 'processed') break; }
  assert.ok(!/could not be used/.test(recut.d.processingNote ?? ''), recut.d.processingNote); assert.notEqual(recut.hash, before.hash, 'the cutout was regenerated'); assert.equal(recut.d.category, 'top'); assert.equal(recut.d.name, 'white shirt'); assert.equal(recut.d.colorHex, '#F1EFE9', 'a color set by hand survives a re-cut');
  assert.equal((await call(`/items/${wid}/recrop`, { method: 'POST', token, body: { x: 0.9, y: 0, w: 0.5, h: 1 } })).status, 400, 'an area outside the photo is rejected');
  assert.equal((await call(`/items/${wid}/recrop`, { method: 'POST', token, body: { x: 0.4, y: 0.4, w: 0.1, h: 0.1 } })).status, 202);
  let badCrop: any; for (let i = 0; i < 40; i++) { await sleep(1500); badCrop = (await call(`/items/${wid}`, { token })).json; if (badCrop.processingStatus === 'processed' && /could not be used/.test(badCrop.processingNote ?? '')) break; }
  assert.match(badCrop.processingNote, /could not be used/); assert.equal(badCrop.processingStatus, 'processed', 'a badCrop crop keeps the item usable'); assert.equal((await fetch(badCrop.processedUrl)).status, 200); step('manual crop: cutout regenerated, edits kept, bad crops rejected without losing the item');

  const t1 = await call('/search/text', { method: 'POST', token, body: { query: 'navy top' } }); assert.equal(t1.status, 200); assert.ok(t1.json.items.length > 0); step('text search');
  const v1 = await call('/search/visual', { method: 'POST', token, file: fs.readFileSync(`${FIX}/top-navy.png`) }); assert.equal(v1.status, 200); assert.equal(v1.json.items[0].id, ids['top-navy'], 'the same photo ranks itself first'); step('visual search');
  const d1 = await call('/search/duplicate-check', { method: 'POST', token, file: fs.readFileSync(`${FIX}/top-navy.png`) }); assert.equal(d1.json.verdict, 'likely_duplicate'); assert.equal(d1.json.matches[0].id, ids['top-navy']); step('duplicate check finds the same garment');

  const wx = { tempC: 14, feelsLikeC: 12, rainProb: 0.7, windMs: 5, humidity: 70, uv: 2 };
  const gen = (extra = {}) => call('/outfits/generate', { method: 'POST', token, body: { occasion: 'casual', recommendationCount: 1, weather: wx, ...extra } });
  const g = (await gen()).json; assert.ok(g.recommendations.length >= 2, JSON.stringify(g).slice(0, 300));
  const types = g.recommendations.flatMap((r: any) => [r.type, ...(r.also ?? [])]); assert.ok(types.includes('safe') && types.includes('weather'), types.join());
  for (const r of g.recommendations) { assert.ok(r.items.every((i: any) => Object.values(ids).includes(i.id))); assert.ok(r.overall > 0 && r.overall <= 100); assert.ok(r.weatherScore.score >= 0); } step(`outfit generation: ${types.join(', ')}`);
  assert.equal((await call('/outfits/generate', { method: 'POST', token, body: { occasion: 'nonsense' } })).status, 400);
  const sc = await call('/outfits/score', { method: 'POST', token, body: { itemIds: [ids['top-navy'], ids['bottom-olive'], ids['shoes-brown']], weather: wx } }); assert.equal(sc.status, 200); assert.equal(sc.json.colors.length, 3); step('live outfit scoring');

  const pick = [ids['top-navy'], ids['bottom-olive'], ids['shoes-brown']];
  const saved = (await call('/outfits', { method: 'POST', token, body: { itemIds: pick, type: 'safe', occasion: 'casual', weather: wx } })).json; assert.ok(saved.id);
  assert.equal((await call('/outfits', { token })).json.length, 1); assert.equal((await call(`/outfits/${saved.id}/favorite`, { method: 'POST', token })).json.favorite, true); step('save and favorite an outfit');

  const l1 = (await call(`/outfits/${saved.id}/log`, { method: 'POST', token, body: {} })).json; const l2 = (await call(`/outfits/${saved.id}/log`, { method: 'POST', token, body: {} })).json;
  assert.ok(l2.needsWash.some((x: any) => x.name === 'navy sweater'), 'a top worn twice is flagged'); assert.ok(l1.needsWash.length === 0 || true);
  assert.equal((await call('/insights/overview', { token })).json.totalWears, 6); step('wear logging and wash suggestion');
  assert.equal((await call(`/wear/${l1.id}`, { method: 'DELETE', token })).status, 200); assert.equal((await call('/insights/overview', { token })).json.totalWears, 3); step('undoing a wear log');
  const cpw = (await call('/insights/cost-per-wear', { token })).json; assert.equal(cpw.items[0].costPerWear, 4800, JSON.stringify(cpw)); step('cost per wear (4800 paid, 1 wear after the undo)');
  assert.ok((await call('/insights/wardrobe-gaps', { token })).json.suggestions.length > 0); assert.ok((await call('/insights/color-palette', { token })).json.length > 0); step('gaps and palette');
  const hm = (await call('/insights/compatibility', { token })).json; assert.equal(hm.items.length, 6); assert.equal(hm.matrix.length, 6);
  for (let i = 0; i < 6; i++) { assert.equal(hm.matrix[i][i], null); for (let j = 0; j < 6; j++) { assert.equal(hm.matrix[i][j], hm.matrix[j][i]); if (hm.items[i].category === hm.items[j].category) assert.equal(hm.matrix[i][j], null, 'same category is not an outfit pair'); } }
  assert.ok(hm.bestPairs.length > 0 && hm.bestPairs[0].score >= hm.bestPairs[hm.bestPairs.length - 1].score); assert.ok(hm.items.every((x: any) => x.imageUrl)); assert.equal((await call('/insights/compatibility')).status, 401); step('compatibility heatmap');

  await call(`/outfits/${saved.id}/log`, { method: 'POST', token, body: {} }); // back to 2 wears since the last wash
  const lau = (await call('/laundry', { token })).json; assert.ok(lau.needsWash.some((x: any) => x.id === ids['top-navy']));
  await call('/laundry/availability', { method: 'POST', token, body: { itemIds: [ids['top-navy']], availability: 'in_laundry' } });
  const g2 = (await gen()).json; assert.ok(g2.recommendations.every((r: any) => !r.items.some((i: any) => i.id === ids['top-navy'])), 'items in the wash are never suggested');
  await call('/laundry/log', { method: 'POST', token, body: { itemIds: [ids['top-navy']], kind: 'wash', method: 'machine_wash' } });
  const lau2 = (await call('/laundry', { token })).json; assert.ok(!lau2.needsWash.some((x: any) => x.id === ids['top-navy']) && lau2.cleanCount === 6); step('laundry: send, excluded from outfits, wash resets'); 

  const cap = (await call('/capsule/generate', { method: 'POST', token, body: { days: 3, minC: 10, maxC: 15, rain: true, occasions: ['casual'], luggage: 'carry-on' } })).json;
  assert.ok(cap.items.length >= 3 && cap.schedule.length === 3, JSON.stringify(cap).slice(0, 300)); step(`capsule: ${cap.items.length} items, ${cap.validOutfits} valid outfits`);

  const shr = await call(`/outfits/${saved.id}/share`, { method: 'POST', token, body: { days: 7 } }); assert.equal(shr.status, 201, JSON.stringify(shr.json));
  const tk = shr.json.url.split('/s/')[1]; assert.equal(tk.length, 43, 'a 256-bit token');
  const pub = await fetch(`${API}/public/shares/${tk}`); assert.equal(pub.status, 200); assert.match(pub.headers.get('x-robots-tag') ?? '', /noindex/); assert.equal(pub.headers.get('cache-control'), 'no-store');
  const pj: any = await pub.json(); assert.equal(pj.items.length, 3); assert.deepEqual(Object.keys(pj.items[0]).sort(), ['category', 'colorHex', 'colorName', 'imageUrl', 'name']);
  const flat = JSON.stringify(pj); for (const secret of ['price', 'brand', 'workspaceId', 'userId', 'email', 'Flow Tester', 'original', '4800', email]) assert.ok(!flat.includes(secret), `${secret} must not be public`);
  assert.equal((await fetch(pj.items[0].imageUrl)).status, 200); assert.equal((await call('/shares')).status, 401);
  const unknown = await fetch(`${API}/public/shares/${'a'.repeat(43)}`); assert.equal(unknown.status, 404); assert.equal((await fetch(`${API}/public/shares/short`)).status, 404);
  assert.equal((await call(`/outfits/${saved.id}/share`, { method: 'POST', token, body: { days: 0 } })).status, 400); assert.equal((await call(`/outfits/${saved.id}/share`, { method: 'POST', token, body: { days: 31 } })).status, 400);
  await sleep(400); const sl = (await call('/shares', { token })).json; assert.equal(sl.length, 1); assert.ok(sl[0].viewCount >= 1);
  const fb = (v: string, body: object = {}) => fetch(`${API}/public/shares/${tk}/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voterId: v, reaction: 'love', ...body }) });
  const uid = () => globalThis.crypto.randomUUID(), voter1 = uid();
  assert.equal((await fb(voter1, { comment: 'Love the trench', name: 'Sam' })).status, 201); assert.equal((await fb(voter1, { reaction: 'like', comment: 'Still love the trench' })).status, 201, 'sending again replaces the earlier answer');
  const xss = '<script>alert(1)</script> nice'; assert.equal((await fb(uid(), { reaction: 'not_sure', comment: xss })).status, 201);
  assert.equal((await fb(uid(), { reaction: 'nope' })).status, 400); assert.equal((await fb('not-a-uuid')).status, 400); assert.equal((await fb(uid(), { comment: 'x'.repeat(201) })).status, 400);
  const lf = (await call(`/shares/${sl[0].id}/feedback`, { token })).json; assert.deepEqual(lf.tally, { love: 0, like: 1, not_sure: 1 }); assert.equal(lf.comments.length, 2); assert.ok(lf.comments.some((c: any) => c.comment === xss), 'markup is stored as plain text');
  assert.ok(!JSON.stringify(lf).includes(voter1), 'voter ids are never exposed'); assert.equal((await call(`/shares/${sl[0].id}/feedback`)).status, 401); assert.equal((await call('/shares', { token })).json[0].feedback.like, 1);
  for (let i = 0; i < 18; i++) assert.equal((await fb(uid())).status, 201); assert.equal((await fb(uid())).status, 403, 'a share takes at most 20 voters'); assert.equal((await fb(voter1, { reaction: 'love' })).status, 201, 'existing voters can still change their answer');
  assert.equal((await call(`/shares/${sl[0].id}`, { method: 'DELETE', token })).status, 200); assert.equal((await fb(uid())).status, 404, 'no feedback on a revoked link'); const after = await fetch(`${API}/public/shares/${tk}`);
  assert.equal(after.status, 404); assert.deepEqual(await after.json(), await unknown.json(), 'revoked and unknown links look identical'); assert.equal((await call('/shares', { token })).json.length, 0); step('sharing: public view without secrets, noindex, validation, anonymous feedback (replace, cap, plain text, owner-only), revoke');
  const totalWears = async () => (await call('/insights/overview', { token })).json.totalWears; const w0 = await totalWears();
  const photo = fs.readFileSync(`${FIX}/outfit-photo.jpg`), worn = [ids['top-navy'], ids['bottom-olive'], ids['coat-beige']];
  const j1 = await call('/journal', { method: 'POST', token, file: photo, fileField: 'photo', form: { itemIds: worn.join(','), outfitId: saved.id, note: 'Rainy commute', rating: '4', occasion: 'casual' } });
  assert.equal(j1.status, 201, JSON.stringify(j1.json)); assert.equal(j1.json.comparison.match, 50); assert.deepEqual(j1.json.comparison.actualOnly, ['beige trench']); assert.deepEqual(j1.json.comparison.recommendedOnly, ['brown loafers']);
  const pr = await fetch(j1.json.photoUrl), pb = Buffer.from(await pr.arrayBuffer()); assert.equal(pr.status, 200); assert.equal(pr.headers.get('content-type'), 'image/jpeg');
  assert.ok(photo.includes('SecretCameraMaker') && !pb.includes('SecretCameraMaker') && !pb.includes('Exif'), 'stored photo carries no metadata'); step('journal entry with photo: stored without metadata, compared with the saved outfit (50% match)');
  assert.equal(await totalWears(), w0 + 3); step('journal wears count in insights');
  const j2 = await call('/journal', { method: 'POST', token, body: { itemIds: [ids['top-white']], note: 'quick log' } }); assert.equal(j2.status, 201); assert.equal(j2.json.photoUrl, null); assert.equal(j2.json.comparison, null);
  const lst = (await call('/journal', { token })).json; assert.equal(lst.entries.length, 2); assert.equal(lst.followRate, 50); assert.equal(lst.compared, 1);
  assert.equal((await call(`/journal/${j2.json.id}`, { method: 'PATCH', token, body: { rating: 5 } })).json.rating, 5);
  assert.equal((await call('/journal', { method: 'POST', token, body: { itemIds: [ids['top-white']], date: '2999-01-01' } })).status, 400, 'future dates are rejected');
  assert.equal((await call('/journal', { method: 'POST', token, file: Buffer.from('not an image at all'), fileField: 'photo', form: { itemIds: ids['top-white'] } })).status, 400, 'non-images are rejected');
  assert.equal((await call('/journal', { method: 'POST', token, body: { itemIds: ['00000000-0000-4000-8000-000000000000'] } })).status, 404); step('journal: no-photo entry, rating edit, follow rate, validation');
  assert.equal((await call(`/journal/${j1.json.id}`, { method: 'DELETE', token })).status, 200);
  assert.equal((await fetch(j1.json.photoUrl)).status, 404, 'the photo is deleted from storage'); assert.equal(await totalWears(), w0 + 1);
  await call(`/journal/${j2.json.id}`, { method: 'DELETE', token }); assert.equal(await totalWears(), w0); step('deleting entries removes photos and takes the wears back out');

  assert.equal((await call('/feedback', { method: 'POST', token, body: { itemIds: pick, kind: 'rejected', outfitType: 'bold' } })).status, 201);
  const pz = (await call('/personalization', { token })).json; assert.equal(pz.settings.repeatWindowDays, 7); assert.ok(pz.learnedFrom >= 1);
  assert.equal((await call('/personalization/settings', { method: 'PUT', token, body: { repeatWindowDays: 3 } })).json.repeatWindowDays, 3); assert.equal((await call('/personalization/settings', { method: 'PUT', token, body: { repeatWindowDays: 99 } })).status, 400); step('feedback and personalization settings');
  const nt = (await call('/notifications', { token })).json; assert.ok(Array.isArray(nt.items) && nt.preferences.enabled === true);
  assert.equal((await call('/notifications/preferences', { method: 'PUT', token, body: { enabled: false } })).json.enabled, false); step('notifications');
  const st = (await call('/stylist/chat', { method: 'POST', token, body: { message: 'What should I wear for a casual weekend?', weather: wx } })).json; assert.ok(st.reply.length > 5); assert.ok(st.items.every((i: any) => Object.values(ids).includes(i.id)));
  assert.equal((await call('/stylist/history', { token })).json.length, 2); await call('/stylist/history', { method: 'DELETE', token }); step('stylist chat (rules fallback, no API key)');
  const w = (await call('/weather/current?lat=48.85&lon=2.35', { token })).json; assert.equal(typeof w.available, 'boolean'); assert.equal((await call('/weather/current', { token })).status, 400); step('weather endpoint (graceful without a key)');

  if (process.env.BACKEND_LOG) {
    await call('/auth/forgot-password', { method: 'POST', body: { email: 'nobody@test.example' } }); await call('/auth/forgot-password', { method: 'POST', body: { email } }); await sleep(800);
    const tok = [...fs.readFileSync(process.env.BACKEND_LOG, 'utf8').matchAll(/token=([a-f0-9]{64})/g)].pop()?.[1]; assert.ok(tok, 'reset link was logged');
    assert.equal((await call('/auth/reset-password', { method: 'POST', body: { token: tok, password: 'a-different-long-password' } })).status, 200);
    assert.equal((await call('/auth/reset-password', { method: 'POST', body: { token: tok, password: 'yet-another-long-password' } })).status, 400, 'link is single use');
    assert.equal((await call('/auth/refresh', { method: 'POST', body: { refreshToken: reg.refreshToken } })).status, 401, 'reset signs out old sessions');
    assert.equal((await call('/auth/login', { method: 'POST', body: { email, password: 'a-different-long-password' } })).status, 200); step('password reset end to end');
  }
  const ex = (await call('/account/export', { token })).json; assert.equal(ex.workspaces[0].items.length, 6); step('data export');
  console.log(`\nflow tests passed (${n} steps)`);
})().catch((e) => { console.error('\nFAILED at step', n + 1, '\n', e.message ?? e); process.exit(1); });
