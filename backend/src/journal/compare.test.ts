import assert from 'node:assert/strict';
import { compareOutfits } from './compare';
assert.deepEqual(compareOutfits(['a', 'b', 'c'], ['c', 'b', 'a']), { match: 100, kept: ['a', 'b', 'c'], recommendedOnly: [], actualOnly: [] });
const c = compareOutfits(['top', 'bottom', 'shoes'], ['top', 'bottom', 'coat']);
assert.equal(c.match, 50); assert.deepEqual(c.recommendedOnly, ['shoes']); assert.deepEqual(c.actualOnly, ['coat']); assert.deepEqual(c.kept, ['top', 'bottom']);
assert.equal(compareOutfits(['a'], ['b']).match, 0); assert.equal(compareOutfits([], []).match, 0);
assert.equal(compareOutfits(['a', 'a', 'b'], ['b']).match, 50, 'duplicates do not inflate the match');
console.log('journal tests passed');
