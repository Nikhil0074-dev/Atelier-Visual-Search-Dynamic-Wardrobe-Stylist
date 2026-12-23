import assert from 'node:assert/strict';
import { buildCapsule, weatherFromRange } from './capsule';
import { EItem } from '../compatibility/rules';

const it = (id: string, category: string, o: Partial<EItem> = {}): EItem => ({ id, name: id, category, colorHex: '#1B2A49', pattern: 'solid', material: [], style: ['smart casual'], formality: 6, warmth: 5, fit: 'regular', ...o });
const W: EItem[] = [
  it('navy-sweater', 'top', { warmth: 7 }), it('white-shirt', 'top', { colorHex: '#F5F5F5' }), it('grey-tee', 'top', { colorHex: '#808080', formality: 4 }), it('blue-shirt', 'top', { colorHex: '#9CC3E6' }),
  it('olive-chinos', 'bottom', { colorHex: '#6B6B2F' }), it('dark-jeans', 'bottom', { colorHex: '#1B2A49', formality: 5 }), it('grey-trousers', 'bottom', { colorHex: '#808080', formality: 7 }),
  it('loafers', 'shoes', { colorHex: '#6B4226', material: ['leather'] }), it('sneakers', 'shoes', { colorHex: '#F5F5F5', formality: 4 }),
  it('trench', 'outerwear', { colorHex: '#D8C3A5', warmth: 5 }), it('suede-boots', 'shoes', { colorHex: '#6B4226', material: ['suede'] }),
  it('shorts', 'bottom', { colorHex: '#3A8F4F', formality: 1, style: ['athletic'] }),
];
const wx = weatherFromRange(10, 15, true);
const r = buildCapsule({ items: W, days: 5, budget: 8, weather: wx, occasions: ['business', 'casual', 'brunch'] });
assert.ok(r.itemIds.length > 0 && r.itemIds.length <= 8, 'respects luggage budget');
assert.ok(r.itemIds.includes('trench'), 'rain + cool brings the outer layer');
assert.ok(!r.itemIds.includes('shorts'), 'gym shorts filtered by occasions and weather');
assert.equal(r.schedule.length, 5);
for (const d of r.schedule) { assert.ok(d.itemIds.every((id) => r.itemIds.includes(id)), 'day uses only packed items'); assert.ok(d.itemIds.includes('trench')); }
assert.ok(r.validOutfits >= 1);
assert.ok(new Set(r.schedule.map((d) => d.itemIds.join())).size >= 3, 'days are varied');
const tight = buildCapsule({ items: W, days: 5, budget: 4, weather: wx, occasions: [] });
assert.ok(tight.itemIds.length <= 4 && tight.validOutfits >= 1);
assert.deepEqual(buildCapsule({ items: W.filter((i) => i.category !== 'shoes'), days: 3, budget: 8, occasions: [] }).itemIds, []);
assert.ok(buildCapsule({ items: [it('t', 'top'), it('b', 'bottom'), it('s', 'shoes')], days: 4, budget: 8, occasions: [] }).warnings.some((w) => /distinct outfit/.test(w)));
console.log('capsule tests passed');
