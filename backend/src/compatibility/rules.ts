export type EItem = {
  colorName?: string | null;
  id: string; name: string; category: string; colorHex?: string | null; pattern?: string | null; material?: string[];
  fit?: string | null; style?: string[]; formality?: number | null; warmth?: number | null;
};

export const patternScore = (a?: string | null, b?: string | null) => {
  const fam = (p?: string | null) => (p === 'checkered' ? 'plaid' : p ?? 'solid');
  const x = fam(a), y = fam(b);
  if (x === 'solid' && y === 'solid') return 90;
  if (x === 'solid' || y === 'solid') return 85;
  return x === y ? 55 : 35; // two patterns: only same family is workable
};

export const formalityScore = (a?: number | null, b?: number | null) => Math.max(0, 100 - 18 * Math.abs((a ?? 5) - (b ?? 5)));

const ADJ = new Set(['casual|smart casual', 'minimal|smart casual', 'minimal|casual', 'formal|smart casual', 'preppy|smart casual',
  'streetwear|casual', 'athletic|casual', 'vintage|bohemian', 'preppy|formal', 'minimal|formal']);
export function styleScore(a: string[] = [], b: string[] = []) {
  if (!a.length || !b.length) return 60; // unknown, not penalized hard
  let best = 0.35;
  for (const x of a.map((s) => s.toLowerCase())) for (const y of b.map((s) => s.toLowerCase())) {
    if (x === y) best = 1; else if (ADJ.has(`${x}|${y}`) || ADJ.has(`${y}|${x}`)) best = Math.max(best, 0.8);
  }
  return Math.round(best * 100);
}

const COLD = ['wool', 'fleece', 'cashmere', 'flannel', 'tweed', 'knit'], WARM = ['linen', 'chiffon', 'seersucker', 'mesh'];
const has = (m: string[], set: string[]) => m.some((x) => set.some((s) => x.toLowerCase().includes(s)));
export function materialScore(a: string[] = [], b: string[] = []) {
  if (!a.length || !b.length) return 70; // material is estimated and often unknown: stay neutral
  return (has(a, COLD) && has(b, WARM)) || (has(a, WARM) && has(b, COLD)) ? 40 : 80;
}

const cls = (f?: string | null) => {
  const s = (f ?? '').toLowerCase();
  if (/(oversiz|relax|loose|wide|baggy|flare)/.test(s)) return 'loose';
  if (/(fit|slim|skinny|tight|tailor)/.test(s)) return 'slim';
  return s ? 'regular' : '';
};
export function silhouetteScore(a: EItem, b: EItem) {
  const pair = [a.category, b.category].sort().join('|');
  if (pair !== 'bottom|top') return 75;
  const x = cls(a.fit), y = cls(b.fit);
  if (!x || !y) return 75;
  if (x === 'regular' || y === 'regular') return 80;
  return x !== y ? 90 : x === 'slim' ? 70 : 60; // volume contrast reads as intentional
}
