import assert from 'node:assert/strict';
import { buildProfile, preferenceScore, repetitionScore, Feat } from './profile';
import { generate } from '../compatibility/generate';
import { EItem } from '../compatibility/rules';

const f = (id: string, category: string, colorName = 'navy', style = ['casual']): Feat => ({ id, category, colorName, style });
const now = new Date('2026-12-12'), daysAgo = (n: number) => new Date(now.getTime() - n * 864e5);

const A = f('a', 'top'), B = f('b', 'top');
assert.equal(preferenceScore(buildProfile([], [A, B], now), [A]), 50, 'nothing learned means neutral');

const one = preferenceScore(buildProfile([{ itemIds: ['a'], weight: 1, at: daysAgo(1) }], [A, B], now), [A]);
assert.ok(one > 50 && one < 70, `one event nudges, does not swing (${one})`);
const many = buildProfile(Array.from({ length: 12 }, () => ({ itemIds: ['a'], weight: 1, at: daysAgo(2) })), [A, B], now);
assert.ok(preferenceScore(many, [A]) > one + 8, 'more evidence, stronger preference');
const disliked = buildProfile(Array.from({ length: 6 }, () => ({ itemIds: ['b'], weight: -1, at: daysAgo(2) })), [A, B], now);
assert.ok(preferenceScore(disliked, [B]) < 45, 'repeated rejections push the score down');

const fresh = buildProfile([{ itemIds: ['a'], weight: 1, at: daysAgo(1) }], [A], now), stale = buildProfile([{ itemIds: ['a'], weight: 1, at: daysAgo(365) }], [A], now);
assert.ok(preferenceScore(fresh, [A]) > preferenceScore(stale, [A]), 'old taste counts for less');
const olive = f('o', 'bottom', 'olive', ['smart casual']), p2 = buildProfile([...Array.from({ length: 4 }, () => ({ itemIds: ['o'], weight: 1, at: daysAgo(3) }))], [olive], now);
assert.deepEqual(p2.top('color', 1).map((x) => x.name), ['olive']); assert.deepEqual(buildProfile([{ itemIds: ['o'], weight: 1, at: daysAgo(3) }], [olive], now).top('color', 1), [], 'needs 2+ observations to be shown');

const top = f('t', 'top'), shoes = f('s', 'shoes');
assert.equal(repetitionScore([top], new Map(), 7), 100); assert.equal(repetitionScore([top], new Map([['t', 0]]), 0), 100, 'window 0 turns it off');
const yest = repetitionScore([top], new Map([['t', 1]]), 7), week = repetitionScore([top], new Map([['t', 6]]), 7);
assert.ok(yest < week && week > 90 && yest < 80, `${yest} ${week}`);
assert.ok(repetitionScore([shoes], new Map([['s', 1]]), 7) > yest, 'shoes repeat more naturally');
assert.ok(repetitionScore([top, shoes], new Map(), 7, [{ daysSince: 3, itemIds: ['t', 's'] }]) <= 60, 'the same outfit again is penalized');

// the hook changes which outfit generation picks
const it = (id: string): EItem => ({ id, name: id, category: id === 'bottom' ? 'bottom' : id === 'shoes' ? 'shoes' : 'top', colorHex: '#1B2A49', colorName: 'navy', pattern: 'solid', style: ['casual'], formality: 5, warmth: 5, fit: 'regular', material: [] });
const W = [it('b'), it('a'), it('bottom'), it('shoes')];
const pick = (liked: string) => { const p = buildProfile(Array.from({ length: 8 }, () => ({ itemIds: [liked], weight: 1, at: daysAgo(2) })), W, now);
  return generate(W, { mode: 'safe', personal: (x) => preferenceScore(p, x), personalWeight: 0.4 })[0].items[0].id; };
assert.equal(pick('a'), 'a'); assert.equal(pick('b'), 'b');
console.log('personalization tests passed');
