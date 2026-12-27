import assert from 'node:assert/strict';
import { costPerWear, gapAnalysis, palette, styleEvolution, unusedItems } from './analytics';
assert.equal(costPerWear(8000, 40), 200); assert.equal(costPerWear(4000, 2), 2000);
assert.equal(costPerWear(null, 5), null); assert.equal(costPerWear(100, 0), null);
const now = new Date('2026-12-12');
const d = (s: string) => new Date(s);
const u = unusedItems([
  { id: 'a', createdAt: d('2026-01-01'), lastWornAt: d('2026-03-01') }, { id: 'b', createdAt: d('2026-12-01'), lastWornAt: null },
  { id: 'c', createdAt: d('2026-01-01'), lastWornAt: null }, { id: 'd', createdAt: d('2026-01-01'), lastWornAt: d('2026-12-10') }], 90, now);
assert.deepEqual(u.map((x) => x.id), ['c', 'a']); assert.equal(u[0].neverWorn, true);
assert.match(gapAnalysis({ top: 15, bottom: 4, shoes: 2, outerwear: 1 })[0], /15 tops but only 4 bottoms/);
assert.equal(gapAnalysis({ top: 1 }).length, 1);
assert.ok(gapAnalysis({ top: 4, bottom: 4, shoes: 1, outerwear: 1 }).some((m) => /shoes/.test(m)));
assert.deepEqual(gapAnalysis({ top: 4, bottom: 4, shoes: 3, outerwear: 1 }), ['Your categories look balanced.']);
assert.deepEqual(palette([{ colorPrimary: 'Navy' }, { colorPrimary: 'navy' }, { colorPrimary: 'white' }, { colorPrimary: null }])[0], { color: 'navy', count: 2, share: 67 });
const ev = styleEvolution([{ wornOn: d('2026-01-05'), styles: ['casual', 'casual', 'formal'] }, { wornOn: d('2026-06-05'), styles: ['formal'] }]);
assert.deepEqual(ev[0], { month: '2026-01', shares: { casual: 67, formal: 33 } }); assert.equal(ev[1].shares.formal, 100);
console.log('analytics tests passed');
