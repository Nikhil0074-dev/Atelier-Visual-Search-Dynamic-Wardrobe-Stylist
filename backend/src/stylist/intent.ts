const OCC: [string, RegExp][] = [['business', /\b(client|meeting|office|work|interview|business)\b/], ['date', /\b(date|dinner|romantic)\b/], ['brunch', /\bbrunch\b/],
  ['gym', /\b(gym|workout|training)\b/], ['wedding', /\bwedding\b/], ['party', /\b(party|club|celebration)\b/], ['travel', /\b(flight|airport)\b/], ['casual', /\b(casual|weekend|errands)\b/]];
const STOP = new Set(['the', 'and', 'with', 'my', 'for', 'that', 'this', 'what', 'should', 'wear', 'find', 'something', 'matches']);
const toks = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP.has(t));

/** An item the user is talking about: most of the item's own name words appear in the message. */
export function findAnchor<T extends { name: string }>(msg: string, items: T[]): T | undefined {
  const m = new Set(toks(msg)); let best: T | undefined, bs = 0;
  for (const i of items) {
    const t = toks(i.name); if (t.length < 2) continue;
    const s = t.filter((x) => m.has(x)).length / t.length;
    if (s >= 0.6 && s > bs) { best = i; bs = s; }
  }
  return best;
}

export function detectIntent(message: string) {
  const m = message.toLowerCase();
  const wantsPack = /\b(pack|packing|suitcase|luggage|trip)\b/.test(m);
  const occasion = OCC.find(([, re]) => re.test(m))?.[0] ?? null;
  const wantsOutfit = !wantsPack && (!!occasion || /\b(wear|outfit|style|look|match|matches|pair|combine)\b/.test(m));
  return { wantsPack, wantsOutfit, occasion };
}
