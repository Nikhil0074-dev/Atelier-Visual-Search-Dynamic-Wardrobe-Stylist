/** Pure analytics. Nothing here invents data: no price or no wears means null, not zero. */
export const costPerWear = (price: number | null | undefined, wears: number) =>
  price == null || wears <= 0 ? null : Math.round((price / wears) * 100) / 100;

export function unusedItems<T extends { createdAt: Date; lastWornAt: Date | null }>(items: T[], days: number, now = new Date()) {
  const cutoff = now.getTime() - days * 864e5;
  return items
    .map((i) => ({ item: i, since: i.lastWornAt ?? i.createdAt }))
    .filter((x) => x.since.getTime() < cutoff)
    .map((x) => ({ ...x.item, neverWorn: !x.item.lastWornAt, daysSince: Math.floor((now.getTime() - x.since.getTime()) / 864e5) }))
    .sort((a, b) => b.daysSince - a.daysSince);
}

export function gapAnalysis(c: Record<string, number>) {
  const n = (k: string) => c[k] ?? 0, total = Object.values(c).reduce((a, b) => a + b, 0), out: string[] = [];
  if (total < 5) return ['Add at least 5 items for a meaningful wardrobe analysis.'];
  const tops = n('top'), bottoms = n('bottom');
  if (!n('dress') || n('dress') < 2) {
    if (tops >= 2 * Math.max(bottoms, 1)) out.push(`You have ${tops} tops but only ${bottoms} bottoms. Versatile trousers could unlock more outfits.`);
    if (bottoms >= 2 * Math.max(tops, 1)) out.push(`You have ${bottoms} bottoms but only ${tops} tops. A few versatile tops could unlock more outfits.`);
  }
  if (total >= 8 && n('shoes') < 2) out.push(`You have ${n('shoes')} pair${n('shoes') === 1 ? '' : 's'} of shoes. One more pair would add variety.`);
  if (total >= 10 && n('outerwear') === 0) out.push('No outerwear yet. A jacket or coat would cover cooler and wetter days.');
  return out.length ? out : ['Your categories look balanced.'];
}

export function palette(items: { colorPrimary?: string | null }[]) {
  const m = new Map<string, number>(); let known = 0;
  for (const i of items) if (i.colorPrimary) { const k = i.colorPrimary.toLowerCase(); m.set(k, (m.get(k) ?? 0) + 1); known++; }
  return [...m].sort((a, b) => b[1] - a[1]).map(([color, count]) => ({ color, count, share: Math.round((count / known) * 100) }));
}

/** Share of worn items by style tag, per month. */
export function styleEvolution(wears: { wornOn: Date; styles: string[] }[]) {
  const months = new Map<string, Map<string, number>>();
  for (const w of wears) {
    const k = w.wornOn.toISOString().slice(0, 7), m = months.get(k) ?? new Map<string, number>();
    for (const s of w.styles) m.set(s.toLowerCase(), (m.get(s.toLowerCase()) ?? 0) + 1); months.set(k, m);
  }
  return [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([month, m]) => {
    const t = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    return { month, shares: Object.fromEntries([...m].map(([s, c]) => [s, Math.round((c / t) * 100)])) };
  });
}
