import { outfitScore, Cache } from '../compatibility/engine';
import { OCCASIONS, occasionDistance } from '../compatibility/occasions';
import { EItem } from '../compatibility/rules';
import { Weather, weatherEligible, weatherScore } from '../weather/suitability';

export type CapsuleInput = { items: EItem[]; days: number; budget: number; weather?: Weather; occasions: string[] };
type Combo = { ids: string[]; compat: number; weather: number | null; base: string; shoes: string; bottom: string | null };

/** Builds the smallest useful packing set and a day-by-day plan. Only outfits that pass compatibility AND weather checks are counted. */
export function buildCapsule({ items, days, budget, weather: wx, occasions }: CapsuleInput) {
  const warnings: string[] = [], cache: Cache = new Map();
  const ranges = occasions.map((o) => OCCASIONS[o]).filter(Boolean);
  const pool = items.filter((i) => (!wx || weatherEligible(i, wx)) && (!ranges.length || ranges.some((r) => occasionDistance(i, r) <= 2)));
  const by = (c: string, from = pool) => from.filter((i) => i.category === c);
  const empty = (w: string) => ({ itemIds: [] as string[], validOutfits: 0, schedule: [], warnings: [w] });
  if (!by('shoes').length || !(by('dress').length || (by('top').length && by('bottom').length))) return empty('Not enough suitable items: you need shoes plus a top and bottom (or a dress).');

  const needsOuter = !!wx && (wx.rainProb >= 0.4 || wx.feelsLikeC < 15);
  const outerFor = (sel: EItem[]) => { const o = by('outerwear', sel); return o.length ? o.reduce((a, b) => (wx ? weatherScore([...sel, b], wx).score > weatherScore([...sel, a], wx).score : false) ? b : a) : undefined; };

  const combosOf = (sel: EItem[]): Combo[] => {
    const out: Combo[] = [], outer = outerFor(sel);
    const finish = (base: EItem, bottom: EItem | null, shoes: EItem) => {
      const core = [base, ...(bottom ? [bottom] : []), shoes], full = outer ? [...core, outer] : core;
      const compat = outfitScore(full, cache).compat, w = wx ? weatherScore(full, wx).score : null;
      if (compat >= 65 && (w == null || w >= 55)) out.push({ ids: full.map((i) => i.id), compat, weather: w, base: base.id, shoes: shoes.id, bottom: bottom?.id ?? null });
    };
    for (const s of by('shoes', sel)) {
      for (const d of by('dress', sel)) finish(d, null, s);
      for (const t of by('top', sel)) for (const b of by('bottom', sel)) finish(t, b, s);
    }
    return out;
  };

  // Seed with the strongest valid core, then add whichever item unlocks the most new outfits.
  let best: { sel: EItem[]; score: number } | null = null;
  const seeds: EItem[][] = [];
  for (const s of by('shoes').slice(0, 6)) {
    for (const d of by('dress').slice(0, 6)) seeds.push([d, s]);
    for (const t of by('top').slice(0, 8)) for (const b of by('bottom').slice(0, 8)) seeds.push([t, b, s]);
  }
  for (const sel of seeds) { const c = combosOf(sel); const sc = c.length ? Math.max(...c.map((x) => x.compat + (x.weather ?? 0) * 0.3)) : -1; if (sc > (best?.score ?? -1)) best = { sel, score: sc }; }
  if (!best) return empty('No combination of your items is both compatible and suitable for this trip.');

  let sel = best.sel;
  if (needsOuter) { const o = outerFor(pool); if (o) sel = [...sel, o]; else warnings.push('Rain or cold is expected but you have no suitable outerwear.'); }
  const cats = ['top', 'bottom', 'dress', 'shoes'];
  while (sel.length < budget) {
    const base = combosOf(sel).length; let pick: EItem | null = null, gain = 0;
    for (const c of pool.filter((i) => cats.includes(i.category) && !sel.includes(i))) {
      const g = combosOf([...sel, c]).length - base; if (g > gain) { gain = g; pick = c; }
    }
    if (!pick) break; sel = [...sel, pick];
  }

  const all = combosOf(sel);
  const used = { base: new Map<string, number>(), shoes: new Map<string, number>(), bottom: new Map<string, number>() };
  const byId = new Map(sel.map((i) => [i.id, i]));
  const schedule = Array.from({ length: days }, (_, d) => {
    const occ = occasions.length ? occasions[d % occasions.length] : null, range = occ ? OCCASIONS[occ] : null;
    const score = (c: Combo) => c.compat + (c.weather ?? 0) * 0.2 - 25 * (used.base.get(c.base) ?? 0) - 10 * (used.shoes.get(c.shoes) ?? 0) - 10 * (c.bottom ? used.bottom.get(c.bottom) ?? 0 : 0)
      - (range && c.ids.some((id) => occasionDistance(byId.get(id)!, range) > 0) ? 30 : 0);
    const pickC = all.reduce((a, b) => (score(b) > score(a) ? b : a));
    for (const [m, k] of [[used.base, pickC.base], [used.shoes, pickC.shoes], [used.bottom, pickC.bottom]] as const) if (k) m.set(k, (m.get(k) ?? 0) + 1);
    return { day: d + 1, occasion: occ, itemIds: pickC.ids, compat: pickC.compat, weather: pickC.weather };
  });
  if (all.length < days) warnings.push(`Only ${all.length} distinct outfit${all.length === 1 ? '' : 's'} for ${days} days, so some pieces repeat.`);
  if (days > 7) warnings.push('For a trip this long, plan a laundry stop.');
  if (sel.length < budget && sel.length > 0) warnings.push(`Packed ${sel.length} of a possible ${budget}: adding more pieces would not create new outfits.`);
  return { itemIds: sel.map((i) => i.id), validOutfits: all.length, schedule, warnings };
}

export const weatherFromRange = (minC: number, maxC: number, rain: boolean): Weather =>
  ({ tempC: (minC + maxC) / 2, feelsLikeC: (minC + maxC) / 2, humidity: 50, rainProb: rain ? 0.7 : 0, windMs: 3, uv: 3, condition: '' });
