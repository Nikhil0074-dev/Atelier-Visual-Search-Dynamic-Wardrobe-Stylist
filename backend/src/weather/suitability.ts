import { EItem } from '../compatibility/rules';

export type Weather = { tempC: number; feelsLikeC: number; humidity: number; rainProb: number; windMs: number; uv: number; condition: string };
export type WeatherResult = { score: number; parts: Record<string, number>; notes: string[] };

const W = { thermal: 0.5, rain: 0.2, wind: 0.1, breathability: 0.15, uv: 0.05 } as const;
const w = (i: EItem) => i.warmth ?? 5;
const mats = (i: EItem) => (i.material ?? []).map((m) => m.toLowerCase());
const anyMat = (i: EItem, list: string[]) => mats(i).some((m) => list.some((x) => m.includes(x)));

/** Warmth the outfit should provide, from the feels-like temperature (starting thresholds, configurable). */
export const neededWarmth = (feels: number) => (feels <= 0 ? 9 : feels < 10 ? 7.5 : feels < 18 ? 6 : feels < 25 ? 4 : 2.5);

export function outfitWarmth(items: EItem[]) {
  const dress = items.find((i) => i.category === 'dress');
  const base = dress ? w(dress) : (() => {
    const l = items.filter((i) => i.category === 'top' || i.category === 'bottom'); return l.length ? l.reduce((s, i) => s + w(i), 0) / l.length : 5;
  })();
  const outer = items.find((i) => i.category === 'outerwear');
  return Math.min(10, base + (outer ? 0.25 * w(outer) : 0));
}

export function weatherScore(items: EItem[], wx: Weather): WeatherResult {
  const notes: string[] = [];
  const has = (c: string) => items.some((i) => i.category === c);
  const shoes = items.find((i) => i.category === 'shoes');

  const have = outfitWarmth(items), need = neededWarmth(wx.feelsLikeC), gap = have - need;
  const thermal = Math.max(0, 100 - 18 * Math.abs(gap));
  if (gap < -1.5) notes.push('May feel too cold');
  if (gap > 1.5) notes.push('May feel too warm');

  let rain = 100;
  if (wx.rainProb >= 0.4) {
    const k = 0.5 + wx.rainProb / 2; let pen = 0;
    if (!has('outerwear')) { pen += 35; notes.push('Rain likely and no outer layer'); }
    if (shoes && anyMat(shoes, ['suede', 'canvas', 'mesh', 'linen'])) { pen += 35; notes.push('These shoes may not handle rain'); }
    rain = Math.max(0, 100 - pen * k);
  }
  let wind = 100;
  if (wx.windMs >= 8 && !has('outerwear')) { wind = 70; notes.push('Windy: consider an outer layer'); }

  let breath = 100;
  if (wx.humidity >= 75 && wx.tempC >= 20) {
    const heavy = items.filter((i) => anyMat(i, ['wool', 'fleece', 'leather', 'polyester', 'nylon'])).length;
    breath = Math.max(0, 100 - 20 * heavy); if (heavy) notes.push('Humid: some fabrics may not breathe');
  }
  let uv = 100;
  if (wx.uv >= 6 && !has('accessory')) { uv = 85; notes.push('High UV: a hat or sunglasses would help'); }

  const parts = { thermal, rain, wind, breathability: breath, uv };
  const score = (Object.keys(W) as (keyof typeof W)[]).reduce((s, k) => s + W[k] * parts[k], 0);
  return { score: Math.round(score), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])), notes };
}

/** Hard filter: very heavy pieces are not offered in heat. */
export const weatherEligible = (i: EItem, wx: Weather) => !(wx.feelsLikeC >= 26 && w(i) >= 8);
