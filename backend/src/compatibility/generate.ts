import { Cache, outfitScore } from './engine';
import { OCCASIONS, occasionDistance, occasionFit } from './occasions';
import { EItem } from './rules';

export type Mode = 'safe' | 'bold' | 'weather';
export type Opts = {
  mode: Mode; range?: [number, number]; count?: number; beam?: number;
  outerwear?: 'optional' | 'none' | 'required';
  extra?: (items: EItem[]) => number; // weather fit etc., 0..100
  extraWeight?: number; // default 0.3
  personal?: (items: EItem[]) => number; // learned taste + repetition, 0..100
  personalWeight?: number; // default 0.15
};
export type Candidate = { type: Mode; items: EItem[]; objective: number; score: ReturnType<typeof outfitScore>; occasionFit: number | null };

const jaccard = (a: EItem[], b: EItem[]) => {
  const s = new Set(a.map((i) => i.id)); const inter = b.filter((i) => s.has(i.id)).length;
  return inter / (a.length + b.length - inter);
};

export function generate(all: EItem[], o: Opts): Candidate[] {
  const range = o.range;
  const pool = all.filter((i) => !range || occasionDistance(i, range) <= 2); // hard occasion filter
  const by = (c: string) => pool.filter((i) => i.category === c);
  const [tops, dresses, bottoms, shoes, outer, acc] = ['top', 'dress', 'bottom', 'shoes', 'outerwear', 'accessory'].map(by);
  if (!shoes.length || !(dresses.length || (tops.length && bottoms.length))) return [];

  const cache: Cache = new Map();
  const occ = (items: EItem[]) => (range ? items.reduce((s, i) => s + occasionFit(i, range), 0) / items.length : null);
  const objective = (items: EItem[], final = false) => {
    if (items.length < 2) return 0;
    const r = outfitScore(items, cache);
    let v = o.mode !== 'bold' ? r.compat - 0.25 * r.boldness : final && r.compat < 55 ? 0 : 0.6 * r.compat + 0.4 * r.boldness;
    const oc = occ(items); if (oc != null) v = v * 0.85 + oc * 0.15;
    if (o.extra) { const k = o.extraWeight ?? 0.3; v = v * (1 - k) + o.extra(items) * k; }
    if (o.personal) { const k = o.personalWeight ?? 0.15; v = v * (1 - k) + o.personal(items) * k; }
    return v;
  };
  // Keep the best few states per base piece, so the beam cannot collapse onto one favorite top or dress.
  const prune = (beam: EItem[][]) => {
    const seen = new Map<string, number>(), keep: EItem[][] = [];
    for (const { s } of beam.map((s) => ({ s, v: objective(s) })).sort((a, b) => b.v - a.v)) {
      const n = seen.get(s[0].id) ?? 0;
      if (n < 4) { seen.set(s[0].id, n + 1); keep.push(s); }
    }
    return keep.slice(0, o.beam ?? 40);
  };
  const expand = (beam: EItem[][], choices: EItem[], optional: boolean) =>
    prune(beam.flatMap((s) => [...(optional ? [s] : []), ...choices.map((c) => [...s, c])]));

  // Separate paths so one-piece dresses are never pruned against top+bottom pairs at a partial stage.
  const paths: EItem[][][] = [];
  if (tops.length && bottoms.length) paths.push(expand(tops.map((t) => [t]), bottoms, false));
  if (dresses.length) paths.push(dresses.map((d) => [d]));
  let beam = paths.flat();
  beam = expand(beam, shoes, false);
  if (o.outerwear !== 'none' && outer.length) beam = expand(beam, outer, o.outerwear !== 'required');
  if (acc.length) beam = expand(beam, acc, true);

  const ranked: Candidate[] = beam.map((items) => ({ type: o.mode, items, objective: objective(items, true), score: outfitScore(items, cache), occasionFit: occ(items) }))
    .filter((c) => c.objective > 0).sort((a, b) => b.objective - a.objective);

  // Diversity: different base piece and under 50% overlap, relaxing only if needed.
  const want = o.count ?? 1, picked: Candidate[] = [];
  for (const [maxOverlap, needNewBase] of [[0.5, true], [0.7, false]] as const)
    for (const c of ranked) {
      if (picked.length >= want) break;
      if (picked.includes(c)) continue;
      if (picked.every((p) => jaccard(p.items, c.items) < maxOverlap && (!needNewBase || p.items[0].id !== c.items[0].id))) picked.push(c);
    }
  return picked;
}
export { OCCASIONS };
