import { EItem } from './rules';
export const OCCASIONS: Record<string, [number, number]> = {
  gym: [1, 3], casual: [2, 5], brunch: [4, 6], travel: [3, 6], date: [6, 8], business: [7, 9], party: [6, 9], wedding: [8, 10],
};
export const occasionDistance = (i: Pick<EItem, 'formality'>, [lo, hi]: [number, number]) => {
  const f = i.formality ?? 5; return f < lo ? lo - f : f > hi ? f - hi : 0;
};
export const occasionFit = (i: Pick<EItem, 'formality'>, r: [number, number]) => Math.max(0, 100 - 25 * occasionDistance(i, r));
