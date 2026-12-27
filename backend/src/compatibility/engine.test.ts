import assert from 'node:assert/strict';
import { deltaE2000, hexToLab, isNeutral } from './color';
import { pairScore, outfitScore } from './engine';
import { generate } from './generate';
import { EItem } from './rules';

// CIEDE2000 reference pair from Sharma et al. (2005)
assert.ok(Math.abs(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]) - 2.0425) < 1e-3);
assert.ok(deltaE2000(hexToLab('#ffffff'), hexToLab('#ffffff')) < 1e-6);
assert.ok(isNeutral('#1B2A49') && isNeutral('#D8C3A5') && !isNeutral('#C0272D'));

const it = (id: string, category: string, o: Partial<EItem> = {}): EItem =>
  ({ id, name: id, category, colorHex: '#1B2A49', pattern: 'solid', material: [], style: ['casual'], formality: 5, fit: 'regular', ...o });

const navy = it('navy-sweater', 'top', { formality: 5, material: ['wool'] });
const olive = it('olive-chinos', 'bottom', { colorHex: '#6B6B2F', formality: 5 });
assert.ok(pairScore(navy, olive).total >= 75, 'navy + olive');
assert.ok(pairScore(it('w', 'top', { colorHex: '#F5F5F5', formality: 5 }), it('b', 'bottom', { colorHex: '#D8C3A5', formality: 5 })).total >= 80, 'white + beige');
const blazer = it('blazer', 'outerwear', { colorHex: '#111111', formality: 8, style: ['formal'] });
const shorts = it('gym-shorts', 'bottom', { colorHex: '#3A8F4F', formality: 1, style: ['athletic'] });
assert.ok(pairScore(blazer, shorts).total < 55, 'blazer + gym shorts');
assert.equal(pairScore(it('f', 'top', { pattern: 'floral' }), it('p', 'bottom', { pattern: 'plaid' })).parts.pattern, 35);
assert.equal(pairScore(it('a', 'top'), it('b', 'bottom')).parts.pattern, 90);
assert.equal(pairScore(navy, olive).a < pairScore(navy, olive).b, true); // canonical order
assert.equal(pairScore(navy, olive).total, pairScore(olive, navy).total); // symmetric
assert.ok(outfitScore([navy, olive, it('sneakers', 'shoes', { colorHex: '#F5F5F5' })]).compat >= 75);

// generation
const W: EItem[] = [
  navy, it('white-tee', 'top', { colorHex: '#F5F5F5', formality: 3 }), it('red-plaid', 'top', { colorHex: '#C0272D', pattern: 'plaid', formality: 4 }),
  olive, it('jeans', 'bottom', { colorHex: '#2F6DB5', formality: 4 }), it('grey-trousers', 'bottom', { colorHex: '#808080', formality: 7, style: ['smart casual'] }),
  it('sneakers', 'shoes', { colorHex: '#F5F5F5', formality: 3 }), it('loafers', 'shoes', { colorHex: '#6B4226', formality: 7, style: ['smart casual'] }), it('boots', 'shoes', { colorHex: '#111111', formality: 5 }),
  it('trench', 'outerwear', { colorHex: '#D8C3A5', formality: 6 }),
];
const safe = generate(W, { mode: 'safe', count: 3 });
assert.equal(safe.length, 3);
for (const a of safe) for (const b of safe) if (a !== b) assert.notEqual(a.items[0].id, b.items[0].id, 'distinct base pieces');
assert.ok(safe.every((c) => c.items.some((i) => i.category === 'shoes')));
const bold = generate(W, { mode: 'bold', count: 1 })[0];
assert.ok(bold.score.boldness >= safe[0].score.boldness, 'bold is at least as daring as safe');
assert.ok(bold.score.compat >= 55, 'bold stays wearable');
const biz = generate([...W, shorts], { mode: 'safe', range: [7, 9], count: 3 });
assert.ok(biz.every((c) => !c.items.some((i) => i.id === 'gym-shorts' || i.id === 'white-tee')), 'occasion filter');
assert.deepEqual(generate(W.filter((i) => i.category !== 'shoes'), { mode: 'safe' }), []);
assert.deepEqual(generate([], { mode: 'safe' }), []);
const dress = generate([it('dress', 'dress', { formality: 6 }), it('heels', 'shoes', { formality: 7 })], { mode: 'safe' });
assert.equal(dress.length, 1);
console.log('compatibility tests passed');
