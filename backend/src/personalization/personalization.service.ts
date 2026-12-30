import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { EItem } from '../compatibility/rules';
import { Event, Feat, buildProfile, preferenceScore, repetitionScore } from './profile';

const FEEDBACK_WEIGHT: Record<string, (r: any) => number> = { selected: () => 1, rejected: () => -1, rating: (r) => ((r.rating ?? 3) - 3) / 2 };

@Injectable()
export class PersonalizationService {
  constructor(private prisma: PrismaService) {}

  async settings(uid: string) {
    const p: any = await this.prisma.userPreference.findUnique({ where: { userId: uid } });
    return { personalization: p?.personalization ?? true, repeatWindowDays: p?.repeatWindowDays ?? 7 };
  }
  async update(uid: string, s: { personalization?: boolean; repeatWindowDays?: number }) {
    await this.prisma.userPreference.upsert({ where: { userId: uid }, create: { userId: uid, ...s }, update: s });
    return this.settings(uid);
  }

  /** Everything the profile is built from: wear logs, favorites and explicit feedback. */
  private async events(ws: string, uid: string): Promise<Event[]> {
    const [fb, wears, favs, journal]: any[] = await Promise.all([
      this.prisma.feedback.findMany({ where: { workspaceId: ws, userId: uid }, orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.wearLog.findMany({ where: { userId: uid, outfit: { workspaceId: ws } }, orderBy: { wornOn: 'desc' }, take: 200, include: { outfit: { select: { items: { select: { itemId: true } } } } } }),
      this.prisma.outfit.findMany({ where: { workspaceId: ws, favorite: true }, take: 100, include: { items: { select: { itemId: true } } } }),
      this.prisma.journalEntry.findMany({ where: { workspaceId: ws, userId: uid }, orderBy: { wornOn: 'desc' }, take: 200 }),
    ]);
    return [
      ...fb.map((r: any) => ({ itemIds: r.itemIds, weight: (FEEDBACK_WEIGHT[r.kind] ?? (() => 0))(r), at: r.createdAt })),
      ...wears.map((w: any) => ({ itemIds: w.outfit.items.map((i: any) => i.itemId), weight: 1 + (w.feedback ? (w.feedback - 3) * 0.25 : 0), at: w.wornOn })),
      ...journal.map((j: any) => ({ itemIds: j.itemIds, weight: 1 + (j.rating ? (j.rating - 3) * 0.25 : 0), at: j.wornOn })),
      ...favs.map((o: any) => ({ itemIds: o.items.map((i: any) => i.itemId), weight: 1.5, at: o.createdAt })),
    ].filter((e) => e.weight !== 0 && e.itemIds.length);
  }

  /** A scoring function for the generator: 60% learned taste, 40% repetition avoidance. */
  async context(ws: string, uid: string, items: EItem[]) {
    const s = await this.settings(uid), now = new Date();
    const events = s.personalization ? await this.events(ws, uid) : [];
    const profile = buildProfile(events, items, now);
    const lastWorn = new Map<string, number>(), recent: { daysSince: number; itemIds: string[] }[] = [];
    if (s.repeatWindowDays > 0) {
      const since = new Date(now.getTime() - s.repeatWindowDays * 2 * 864e5);
      const logs: any[] = await this.prisma.itemWearLog.findMany({ where: { workspaceId: ws, wornOn: { gte: since } } });
      const bySet = new Map<string, { daysSince: number; itemIds: string[] }>();
      for (const l of logs) {
        const d = Math.floor((now.getTime() - l.wornOn.getTime()) / 864e5);
        lastWorn.set(l.itemId, Math.min(d, lastWorn.get(l.itemId) ?? 1e9));
        const e = bySet.get(l.wearLogId) ?? { daysSince: d, itemIds: [] }; e.itemIds.push(l.itemId); bySet.set(l.wearLogId, e);
      }
      recent.push(...bySet.values());
    }
    const learned = s.personalization && events.length > 0;
    return { active: learned || s.repeatWindowDays > 0, learned,
      score: (x: EItem[]) => 0.6 * (learned ? preferenceScore(profile, x) : 50) + 0.4 * repetitionScore(x, lastWorn, s.repeatWindowDays, recent) };
  }

  async summary(ws: string, uid: string) {
    const s = await this.settings(uid);
    const rows: any[] = await this.prisma.item.findMany({ where: { workspaceId: ws }, select: { id: true, category: true, colorPrimary: true, style: true } });
    const feats: Feat[] = rows.map((r) => ({ id: r.id, category: r.category, colorName: r.colorPrimary, style: r.style }));
    const events = s.personalization ? await this.events(ws, uid) : [];
    const p = buildProfile(events, feats);
    return { settings: s, learnedFrom: events.length,
      likes: { colors: p.top('color', 1), styles: p.top('style', 1) }, dislikes: { colors: p.top('color', -1), styles: p.top('style', -1) } };
  }

  /** Clears explicit feedback. Wear history and favorites are your records, so they are kept; turn personalization off to ignore them. */
  async reset(ws: string, uid: string) {
    const r = await this.prisma.feedback.deleteMany({ where: { workspaceId: ws, userId: uid } });
    return { deletedFeedback: r.count };
  }
}
