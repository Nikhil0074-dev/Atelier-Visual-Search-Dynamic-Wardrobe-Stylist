import { EItem } from '../compatibility/rules';

export type Feat = Pick<EItem, 'id' | 'category'> & Partial<Pick<EItem, 'colorName' | 'style'>>;
export type Event = { itemIds: string[]; weight: number; at: Date };
const K = 3;          // shrinkage: with little evidence, affinity stays near zero
const HALF_LIFE = 90; // days: taste changes, so old events count for less

const keys = (f: Feat) => [`item:${f.id}`, ...(f.colorName ? [`color:${f.colorName.toLowerCase()}`] : []), ...(f.style ?? []).map((s) => `style:${s.toLowerCase()}`)];

/** Learned taste: per-feature affinity in (-1, 1), computed as signed evidence / (total evidence + K). */
export class Profile {
  private m = new Map<string, { sum: number; abs: number; n: number }>();
  constructor(public events: number) {}
  add(key: string, w: number) { const e = this.m.get(key) ?? { sum: 0, abs: 0, n: 0 }; e.sum += w; e.abs += Math.abs(w); e.n++; this.m.set(key, e); }
  aff(key: string) { const e = this.m.get(key); return e ? e.sum / (e.abs + K) : 0; }
  featureAff(f: Feat) {
    const styles = (f.style ?? []).map((s) => this.aff(`style:${s.toLowerCase()}`));
    return 0.5 * this.aff(`item:${f.id}`) + 0.3 * (f.colorName ? this.aff(`color:${f.colorName.toLowerCase()}`) : 0) + 0.2 * (styles.length ? styles.reduce((a, b) => a + b, 0) / styles.length : 0);
  }
  /** What the user can be shown: features with at least 2 supporting observations and a clear lean. */
  top(prefix: 'color' | 'style', sign: 1 | -1, limit = 5) {
    return [...this.m].filter(([k, e]) => k.startsWith(prefix + ':') && e.n >= 2 && sign * (e.sum / (e.abs + K)) > 0.15)
      .map(([k, e]) => ({ name: k.slice(prefix.length + 1), score: Math.round((e.sum / (e.abs + K)) * 100) / 100 }))
      .sort((a, b) => sign * (b.score - a.score)).slice(0, limit);
  }
}

export function buildProfile(events: Event[], feats: Feat[], now = new Date()): Profile {
  const by = new Map(feats.map((f) => [f.id, f])), p = new Profile(events.length);
  for (const ev of events) {
    const w = ev.weight * 0.5 ** (Math.max(0, now.getTime() - ev.at.getTime()) / 864e5 / HALF_LIFE);
    for (const id of ev.itemIds) { const f = by.get(id); if (f) for (const k of keys(f)) p.add(k, w); }
  }
  return p;
}

/** 0..100, exactly 50 when nothing has been learned. */
export const preferenceScore = (p: Profile, items: Feat[]) =>
  items.length ? Math.max(0, Math.min(100, 50 + 50 * (items.reduce((s, i) => s + p.featureAff(i), 0) / items.length))) : 50;

const REWORN = ['shoes', 'outerwear', 'accessory']; // people repeat these naturally, so they cost half as much
/** 0..100: lower when pieces, or nearly the same outfit, were worn inside the user's repeat window. */
export function repetitionScore(items: Feat[], lastWornDays: Map<string, number>, windowDays: number, recent: { daysSince: number; itemIds: string[] }[] = []) {
  if (windowDays <= 0) return 100;
  let pen = 0;
  for (const i of items) {
    const d = lastWornDays.get(i.id); if (d == null || d >= windowDays) continue;
    const base = (30 * (windowDays - d)) / windowDays; pen += REWORN.includes(i.category) ? base / 2 : base;
  }
  const ids = new Set(items.map((i) => i.id));
  for (const r of recent) {
    if (r.daysSince >= windowDays * 2) continue;
    const inter = r.itemIds.filter((x) => ids.has(x)).length;
    if (inter / (ids.size + r.itemIds.length - inter) >= 0.75) { pen += 40; break; } // same outfit again
  }
  return Math.max(0, 100 - Math.min(70, pen));
}
