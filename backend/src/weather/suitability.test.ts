import assert from 'node:assert/strict';
import { neededWarmth, weatherEligible, weatherScore, Weather } from './suitability';
import { generate } from '../compatibility/generate';
import { EItem } from '../compatibility/rules';

const it = (id: string, category: string, o: Partial<EItem> = {}): EItem => ({ id, name: id, category, colorHex: '#1B2A49', pattern: 'solid', material: [], style: ['casual'], formality: 5, warmth: 5, fit: 'regular', ...o });
const wx = (o: Partial<Weather>): Weather => ({ tempC: 20, feelsLikeC: 20, humidity: 50, rainProb: 0, windMs: 2, uv: 2, condition: '', ...o });

const winter = [it('sweater', 'top', { warmth: 8, material: ['wool'] }), it('jeans', 'bottom', { warmth: 5 }), it('boots', 'shoes', { material: ['leather'] }), it('coat', 'outerwear', { warmth: 8 })];
const summer = [it('linen', 'top', { warmth: 2, material: ['linen'] }), it('shorts', 'bottom', { warmth: 2 }), it('sandals', 'shoes')];
const cold = wx({ tempC: 2, feelsLikeC: 0 }), hot = wx({ tempC: 30, feelsLikeC: 32 });
assert.ok(weatherScore(winter, cold).score > weatherScore(summer, cold).score + 30, 'winter outfit wins in the cold');
assert.ok(weatherScore(summer, hot).score > weatherScore(winter, hot).score + 30, 'summer outfit wins in the heat');
assert.ok(weatherScore(summer, cold).notes.includes('May feel too cold'));

const wet = wx({ rainProb: 0.8 });
const suedeNoCoat = [it('t', 'top'), it('b', 'bottom'), it('s', 'shoes', { material: ['suede'] })];
const leatherCoat = [it('t', 'top'), it('b', 'bottom'), it('s', 'shoes', { material: ['leather'] }), it('c', 'outerwear')];
assert.ok(weatherScore(leatherCoat, wet).parts.rain > weatherScore(suedeNoCoat, wet).parts.rain + 40);
assert.equal(weatherScore(suedeNoCoat, wx({ rainProb: 0.1 })).parts.rain, 100, 'no rain penalty when dry');
assert.ok(weatherScore(winter, wx({ tempC: 25, humidity: 85, feelsLikeC: 27 })).parts.breathability < 100);
assert.ok(neededWarmth(-5) > neededWarmth(12) && neededWarmth(12) > neededWarmth(30));
assert.equal(weatherEligible(it('parka', 'outerwear', { warmth: 9 }), hot), false);
assert.equal(weatherEligible(it('parka', 'outerwear', { warmth: 9 }), cold), true);

// the weather mode actually changes the pick
const W = [it('wool-sweater', 'top', { warmth: 9 }), it('tee', 'top', { warmth: 2 }), it('chinos', 'bottom', { warmth: 3 }), it('sneakers', 'shoes', { warmth: 2 })];
const pick = generate(W, { mode: 'weather', count: 1, extra: (x) => weatherScore(x, hot).score, extraWeight: 0.65 })[0];
assert.ok(pick.items.some((i) => i.id === 'tee'), 'hot weather picks the tee');
console.log('weather tests passed');
