export type Prefs = { enabled: boolean; wash_due: boolean; unused: boolean };
export const DEFAULT_PREFS: Prefs = { enabled: true, wash_due: true, unused: true };
export const parsePrefs = (raw: unknown): Prefs => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const b = (k: keyof Prefs) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : DEFAULT_PREFS[k]);
  return { enabled: b('enabled'), wash_due: b('wash_due'), unused: b('unused') };
};

/** ISO 8601 week key, e.g. 2026-W50. */
export function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3); // the Thursday of this week decides the year
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export type NewNotification = { type: string; title: string; body: string; link: string; dedupeKey: string };
const UNUSED_MIN = 3;

/** Pure: decides what to say. The dedupe key caps each type (washing: once a week, unused: once a month). */
export function buildNotifications(i: { now: Date; needsWash: string[]; unusedCount: number; prefs: Prefs }): NewNotification[] {
  if (!i.prefs.enabled) return [];
  const out: NewNotification[] = [];
  if (i.prefs.wash_due && i.needsWash.length) {
    const n = i.needsWash.length, names = i.needsWash.slice(0, 3).join(', ') + (n > 3 ? ` and ${n - 3} more` : '');
    out.push({ type: 'wash_due', title: n === 1 ? '1 item is worth washing' : `${n} items are worth washing`, body: `${names}. Check the care labels first.`, link: '/laundry', dedupeKey: `wash:${isoWeekKey(i.now)}` });
  }
  if (i.prefs.unused && i.unusedCount >= UNUSED_MIN)
    out.push({ type: 'unused', title: `${i.unusedCount} items have not been worn in 90 days`, body: 'Take a look: they may need an outfit, or they may be ready to donate.', link: '/insights', dedupeKey: `unused:${i.now.toISOString().slice(0, 7)}` });
  return out;
}
