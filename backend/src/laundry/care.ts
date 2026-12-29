export const AVAILABILITY = ['clean', 'in_laundry', 'packed', 'borrowed', 'damaged', 'unavailable'] as const;
export const CARE_METHODS = ['machine_wash', 'hand_wash', 'dry_clean', 'spot_clean', 'no_wash'] as const;

export type Careable = { category: string; availability: string; wearsSinceWash: number; washAfterWears?: number | null; material?: string[]; careMethod?: string | null };

// Starting guesses only. null = never suggest washing automatically.
const DEFAULTS: Record<string, number | null> = { top: 2, dress: 2, bottom: 5, outerwear: 20, shoes: null, accessory: null };

/** Wears before a wash is suggested. An explicit per-item value wins (0 means never suggest). */
export function washThreshold(i: Careable): number | null {
  if (i.washAfterWears != null) return i.washAfterWears === 0 ? null : i.washAfterWears;
  const base = DEFAULTS[i.category] ?? null; if (base == null) return null;
  const hardy = (i.material ?? []).some((m) => /wool|denim|leather/i.test(m)) || i.careMethod === 'dry_clean' || i.careMethod === 'no_wash';
  return hardy ? base * 2 : base;
}
export const needsWash = (i: Careable) => { const t = washThreshold(i); return i.availability === 'clean' && t != null && i.wearsSinceWash >= t; };
export const washMessage = (name: string, wears: number) =>
  `Your ${name} has been worn ${wears} time${wears === 1 ? '' : 's'} since its last wash. Check its care label before washing.`;
