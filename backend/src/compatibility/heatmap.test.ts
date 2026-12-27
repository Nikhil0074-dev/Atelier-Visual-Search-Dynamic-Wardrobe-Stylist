import assert from 'node:assert/strict';
import { GOOD, buildHeatmap, complementary } from './heatmap';
import { EItem } from './rules';
const it = (id: string, category: string, o: Partial<EItem> = {}): EItem => ({ id, name: id, category, colorHex: '#1B2A49', pattern: 'solid', material: [], style: ['casual'], formality: 5, warmth: 5, fit: 'regular', ...o });
const W: EItem[] = [
  it('navy-top', 'top'), it('white-top', 'top', { colorHex: '#F5F5F5' }), it('olive-pants', 'bottom', { colorHex: '#6B6B2F' }), it('grey-pants', 'bottom', { colorHex: '#808080' }),
  it('white-sneakers', 'shoes', { colorHex: '#F5F5F5' }), it('trench', 'outerwear', { colorHex: '#D8C3A5' }),
  // loud, formal, patterned: clashes with the casual, plain wardrobe
  it('neon-plaid-dress', 'dress', { colorHex: '#FF1493', pattern: 'plaid', style: ['formal'], formality: 9 }),
];
const h = buildHeatmap(W), ix = (id: string) => W.findIndex((x) => x.id === id), cell = (a: string, b: string) => h.matrix[ix(a)][ix(b)];
for (let i = 0; i < W.length; i++) { assert.equal(h.matrix[i][i], null, 'no self score'); for (let j = 0; j < W.length; j++) assert.equal(h.matrix[i][j], h.matrix[j][i], 'symmetric'); }
assert.equal(cell('navy-top', 'white-top'), null, 'two tops are not an outfit'); assert.equal(cell('white-sneakers', 'white-sneakers'), null); assert.equal(cell('neon-plaid-dress', 'navy-top'), null, 'a dress does not pair with a top');
assert.ok(cell('navy-top', 'olive-pants')! >= GOOD && cell('white-top', 'grey-pants')! >= GOOD, 'sensible pairs score well');
assert.ok(cell('neon-plaid-dress', 'white-sneakers')! < cell('navy-top', 'white-sneakers')!, 'the loud dress pairs worse than the plain top');
assert.ok(complementary({ category: 'top' }, { category: 'bottom' }) && !complementary({ category: 'top' }, { category: 'top' }) && !complementary({ category: 'dress' }, { category: 'top' }));
const s = (id: string) => h.stats[ix(id)];
assert.equal(s('navy-top').partners, 4); assert.equal(s('neon-plaid-dress').partners, 2);
assert.ok(h.mostVersatile.length > 0 && h.mostVersatile.every((id) => s(id).good > 0), 'versatile items have good matches');
assert.ok(!h.mostVersatile.includes('neon-plaid-dress'));
assert.deepEqual(h.notEnoughPartners, ['neon-plaid-dress'], 'with 2 possible partners it is not judged');
assert.ok(h.bestPairs.length === 5 && h.bestPairs.every((p, i, a) => i === 0 || a[i - 1].score >= p.score), 'best pairs are sorted');
const lonely = buildHeatmap([...W, it('plaid-top', 'top', { colorHex: '#FF1493', pattern: 'plaid', style: ['formal'], formality: 9 })]);
assert.ok(lonely.isolated.some((x) => x.id === 'plaid-top'), 'a loud formal top that matches nothing is flagged isolated'); assert.ok(lonely.isolated.every((x) => x.bestScore != null));
assert.deepEqual(buildHeatmap([]).matrix, []); assert.equal(buildHeatmap([it('a', 'top')]).stats[0].versatility, null, 'one item: no verdict');
console.log('heatmap tests passed');
