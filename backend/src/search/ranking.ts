/** Pure scoring helpers. Kept free of I/O so they can be unit tested and tuned. */
export const THRESHOLDS = {
  duplicate: Number(process.env.DUPLICATE_THRESHOLD ?? 0.9),
  similar: Number(process.env.SIMILAR_THRESHOLD ?? 0.8),
};
export type Verdict = 'likely_duplicate' | 'similar' | 'unique';

export function verdict(top: number | undefined): Verdict {
  if (top == null) return 'unique';
  if (top >= THRESHOLDS.duplicate) return 'likely_duplicate';
  if (top >= THRESHOLDS.similar) return 'similar';
  return 'unique';
}

/** Scales scores to 0..1 within one result set so image, text and keyword signals are comparable. */
export function normalize(m: Map<string, number>): Map<string, number> {
  const v = [...m.values()]; const lo = Math.min(...v), hi = Math.max(...v);
  return new Map([...m].map(([k, x]) => [k, hi === lo ? 1 : (x - lo) / (hi - lo)]));
}

export function keywordScore(query: string, item: Record<string, any>): number {
  const hay = [item.name, item.category, item.subcategory, item.colorPrimary, item.pattern, ...(item.style ?? []), ...(item.material ?? [])]
    .filter(Boolean).join(' ').toLowerCase();
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);
  return tokens.length ? tokens.filter((t) => hay.includes(t)).length / tokens.length : 0;
}

const W = { img: 0.5, txt: 0.3, kw: 0.2 } as const;
/** Weighted fusion over whichever signals are present; weights renormalize when one is missing. */
export function fuse(c: { img?: Map<string, number>; txt?: Map<string, number>; kw?: Map<string, number> }, ids: string[]) {
  const parts = (Object.keys(W) as (keyof typeof W)[]).filter((k) => c[k]);
  const total = parts.reduce((a, k) => a + W[k], 0) || 1;
  return ids
    .map((id) => ({ id, score: parts.reduce((a, k) => a + W[k] * (c[k]!.get(id) ?? 0), 0) / total }))
    .sort((a, b) => b.score - a.score);
}
