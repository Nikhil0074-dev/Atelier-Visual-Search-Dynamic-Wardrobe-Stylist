import { Cache, pairScore } from './engine';
import { EItem } from './rules';

/** Which categories can be worn together. Two tops (or two pairs of shoes) are never an outfit, so they get no score. */
const PARTNERS: Record<string, string[]> = {
  top: ['bottom', 'shoes', 'outerwear', 'accessory'], bottom: ['top', 'shoes', 'outerwear', 'accessory'], dress: ['shoes', 'outerwear', 'accessory'],
  shoes: ['top', 'bottom', 'dress', 'outerwear'], outerwear: ['top', 'bottom', 'dress', 'shoes'], accessory: ['top', 'bottom', 'dress'],
};
export const complementary = (a: Pick<EItem, 'category'>, b: Pick<EItem, 'category'>) => PARTNERS[a.category]?.includes(b.category) ?? false;
export const GOOD = 75;        // a pair at or above this reads as a strong match
const MIN_PARTNERS = 3;        // fewer than this and a verdict would be about the wardrobe, not the item

export function buildHeatmap(items: EItem[]) {
  const cache: Cache = new Map(), n = items.length;
  const matrix: (number | null)[][] = Array.from({ length: n }, () => Array<number | null>(n).fill(null));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
    if (complementary(items[i], items[j])) matrix[i][j] = matrix[j][i] = pairScore(items[i], items[j], cache).total;

  const stats = items.map((it, i) => {
    const partners = matrix[i].map((v, j) => (v == null ? -1 : j)).filter((j) => j >= 0);
    const good = partners.filter((j) => (matrix[i][j] as number) >= GOOD).length;
    const best = partners.reduce<number>((b, j) => (b < 0 || (matrix[i][j] as number) > (matrix[i][b] as number) ? j : b), -1);
    return { id: it.id, partners: partners.length, good, versatility: partners.length ? Math.round((good / partners.length) * 100) : null,
      bestPartnerId: best >= 0 ? items[best].id : null, bestScore: best >= 0 ? (matrix[i][best] as number) : null };
  });
  const judged = stats.filter((s) => s.partners >= MIN_PARTNERS);
  const mostVersatile = [...judged].filter((s) => s.good > 0).sort((a, b) => (b.versatility! - a.versatility!) || (b.good - a.good)).slice(0, 3).map((s) => s.id);
  const isolated = judged.filter((s) => s.good <= 1 && (s.versatility ?? 0) < 25).sort((a, b) => a.versatility! - b.versatility!).slice(0, 3)
    .map((s) => ({ id: s.id, versatility: s.versatility, bestPartnerId: s.bestPartnerId, bestScore: s.bestScore }));
  const bestPairs: { a: string; b: string; score: number }[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (matrix[i][j] != null) bestPairs.push({ a: items[i].id, b: items[j].id, score: matrix[i][j] as number });
  bestPairs.sort((x, y) => y.score - x.score);
  return { items: items.map((i) => ({ id: i.id, name: i.name, category: i.category })), matrix, stats, mostVersatile, isolated, bestPairs: bestPairs.slice(0, 5),
    notEnoughPartners: stats.filter((s) => s.partners < MIN_PARTNERS).map((s) => s.id), threshold: GOOD };
}
