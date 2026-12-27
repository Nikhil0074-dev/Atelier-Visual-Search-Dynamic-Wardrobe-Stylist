import { deltaE2000, harmony, hexToLab, isNeutral, lch } from './color';
import { EItem, formalityScore, materialScore, patternScore, silhouetteScore, styleScore } from './rules';

export const RULE_VERSION = 'v1';
export const WEIGHTS = { color: 0.25, pattern: 0.15, formality: 0.2, style: 0.2, material: 0.1, silhouette: 0.1 } as const;
export type Parts = Record<keyof typeof WEIGHTS, number>;
export type PairResult = { a: string; b: string; total: number; parts: Parts; relation: string };
export type Cache = Map<string, PairResult>;

export function pairScore(a: EItem, b: EItem, cache?: Cache): PairResult {
  const [x, y] = a.id < b.id ? [a, b] : [b, a], key = x.id + '|' + y.id;
  const hit = cache?.get(key); if (hit) return hit;
  const h = harmony(x.colorHex, y.colorHex);
  const parts: Parts = {
    color: h.score, pattern: patternScore(x.pattern, y.pattern), formality: formalityScore(x.formality, y.formality),
    style: styleScore(x.style, y.style), material: materialScore(x.material, y.material), silhouette: silhouetteScore(x, y),
  };
  const total = (Object.keys(WEIGHTS) as (keyof Parts)[]).reduce((s, k) => s + parts[k] * WEIGHTS[k], 0);
  // Hard rule: a very large formality gap (e.g. blazer + gym shorts) cannot be rescued by matching colors.
  const gap = Math.abs((x.formality ?? 5) - (y.formality ?? 5));
  const r = { a: x.id, b: y.id, total: Math.round((gap >= 6 ? Math.min(total, 50) : total) * 10) / 10, parts, relation: h.relation };
  cache?.set(key, r); return r;
}

/** 0..100: how daring an outfit is. Used to separate "safe" from "bold", never as a quality score. */
export function boldness(items: EItem[]): number {
  const colored = items.filter((i) => i.colorHex && !isNeutral(i.colorHex)).length;
  const patterned = items.filter((i) => (i.pattern ?? 'solid') !== 'solid').length;
  let contrast = 0;
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++)
    if (items[i].colorHex && items[j].colorHex) contrast = Math.max(contrast, deltaE2000(hexToLab(items[i].colorHex!), hexToLab(items[j].colorHex!)) / 60);
  return Math.round(Math.min(100, colored * 20 + patterned * 15 + Math.min(1, contrast) * 40));
}

const GOOD: Record<keyof Parts, string> = { color: 'The colors work well together', pattern: 'The patterns are balanced', formality: 'Formality levels match',
  style: 'The styles are consistent', material: 'The fabrics suit each other', silhouette: 'The proportions are balanced' };
const BAD: Record<keyof Parts, string> = { color: 'Some colors may clash', pattern: 'The patterns compete', formality: 'Formality levels are far apart',
  style: 'The styles pull in different directions', material: 'The fabrics suit different seasons', silhouette: 'The proportions are similar' };

export function outfitScore(items: EItem[], cache?: Cache) {
  const pairs: PairResult[] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) pairs.push(pairScore(items[i], items[j], cache));
  const keys = Object.keys(WEIGHTS) as (keyof Parts)[];
  const parts = Object.fromEntries(keys.map((k) => [k, pairs.length ? Math.round(pairs.reduce((s, p) => s + p.parts[k], 0) / pairs.length) : 0])) as Parts;
  let compat = pairs.length ? pairs.reduce((s, p) => s + p.total, 0) / pairs.length : 0;

  const loud = new Set(items.filter((i) => i.colorHex && !isNeutral(i.colorHex)).map((i) => Math.round(lch(hexToLab(i.colorHex!)).h / 40)));
  if (loud.size > 3) compat -= 15; // too many competing hues
  const f = items.map((i) => i.formality ?? 5), spread = Math.max(...f) - Math.min(...f);
  if (items.length && spread > 3) compat -= 10 * (spread - 3);
  compat = Math.round(Math.max(0, Math.min(100, compat)) * 10) / 10;

  const strengths = keys.filter((k) => parts[k] >= 80).map((k) => GOOD[k]);
  const concerns = keys.filter((k) => parts[k] < 55).map((k) => BAD[k]);
  if (loud.size > 3) concerns.push('Too many different colors');
  if (spread > 3) concerns.push('Pieces differ a lot in formality');
  return { compat, parts, pairs, boldness: boldness(items), ruleVersion: RULE_VERSION,
    explanation: { strengths, concerns, summary: [...strengths.slice(0, 2), ...concerns.slice(0, 2)].join('. ') + '.' } };
}
