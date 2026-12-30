import assert from 'node:assert/strict';
import { verdict, normalize, keywordScore, fuse } from './ranking';
assert.equal(verdict(undefined), 'unique'); assert.equal(verdict(0.79), 'unique'); assert.equal(verdict(0.80), 'similar');
assert.equal(verdict(0.899), 'similar'); assert.equal(verdict(0.90), 'likely_duplicate');
const n = normalize(new Map([['a', 0.9], ['b', 0.7], ['c', 0.8]])); assert.equal(n.get('a'), 1); assert.equal(n.get('b'), 0); assert.ok(Math.abs(n.get('c')! - 0.5) < 1e-9);
assert.equal(normalize(new Map([['x', 0.3]])).get('x'), 1);
const item = { name: 'navy wool sweater', category: 'top', colorPrimary: 'navy', style: ['casual'], material: ['wool'] };
assert.equal(keywordScore('navy sweater', item), 1); assert.equal(keywordScore('red sweater', item), 0.5); assert.equal(keywordScore('', item), 0);
// text-only: kw breaks a tie in vector score
const r = fuse({ txt: new Map([['a', 1], ['b', 1]]), kw: new Map([['a', 0], ['b', 1]]) }, ['a', 'b']); assert.equal(r[0].id, 'b');
// image-only renormalizes to 0..1
assert.equal(fuse({ img: new Map([['a', 1]]) }, ['a'])[0].score, 1);
console.log('ranking tests passed');
