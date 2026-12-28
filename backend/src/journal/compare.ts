/** Suggested vs actually worn. match = Jaccard overlap of the two item sets, 0..100. */
export function compareOutfits(recommended: string[], actual: string[]) {
  const r = new Set(recommended), a = new Set(actual), kept = [...r].filter((x) => a.has(x));
  const union = new Set([...r, ...a]).size;
  return { match: union ? Math.round((kept.length / union) * 100) : 0, kept, recommendedOnly: [...r].filter((x) => !a.has(x)), actualOnly: [...a].filter((x) => !r.has(x)) };
}
