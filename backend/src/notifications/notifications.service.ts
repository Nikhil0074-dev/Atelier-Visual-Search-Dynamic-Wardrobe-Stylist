import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { needsWash } from '../laundry/care';
import { unusedItems } from '../insights/analytics';
import { Prefs, buildNotifications, parsePrefs } from './rules';

const REFRESH_EVERY_MS = 5 * 60_000;

@Injectable()
export class NotificationsService {
  private last = new Map<string, number>(); // per process; the unique dedupe key is what actually prevents repeats
  constructor(private prisma: PrismaService) {}

  async prefs(uid: string): Promise<Prefs> {
    const p: any = await this.prisma.userPreference.findUnique({ where: { userId: uid } });
    return parsePrefs(p?.notifications);
  }
  async setPrefs(uid: string, patch: Partial<Prefs>) {
    const next = { ...(await this.prefs(uid)), ...patch };
    await this.prisma.userPreference.upsert({ where: { userId: uid }, create: { userId: uid, notifications: next }, update: { notifications: next } });
    return next;
  }

  /** Lazily generates notifications when the user opens the app, so there is no scheduler to run or monitor. */
  async refresh(ws: string, uid: string) {
    if (Date.now() - (this.last.get(uid) ?? 0) < REFRESH_EVERY_MS) return;
    this.last.set(uid, Date.now());
    const prefs = await this.prefs(uid); if (!prefs.enabled) return;
    const items: any[] = await this.prisma.item.findMany({ where: { workspaceId: ws, processingStatus: 'processed', category: { not: 'unclassified' } } });
    const g = await this.prisma.itemWearLog.groupBy({ by: ['itemId'], where: { workspaceId: ws }, _max: { wornOn: true } });
    const last = new Map<string, Date | null>(g.map((x: any) => [x.itemId, x._max.wornOn] as [string, Date | null]));
    const now = new Date();
    const data = buildNotifications({ now, prefs, needsWash: items.filter(needsWash).map((i) => i.name),
      unusedCount: unusedItems(items.map((i) => ({ createdAt: i.createdAt, lastWornAt: last.get(i.id) ?? null })), 90, now).length });
    if (data.length) await this.prisma.notification.createMany({ data: data.map((d) => ({ ...d, workspaceId: ws, userId: uid })), skipDuplicates: true });
  }

  async list(ws: string, uid: string) {
    await this.refresh(ws, uid);
    const [items, unread, prefs] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId: uid }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.notification.count({ where: { userId: uid, readAt: null } }), this.prefs(uid)]);
    return { items, unread, preferences: prefs };
  }
  async unread(ws: string, uid: string) { await this.refresh(ws, uid); return { unread: await this.prisma.notification.count({ where: { userId: uid, readAt: null } }) }; }

  async read(uid: string, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, userId: uid, readAt: null }, data: { readAt: new Date() } });
    if (!r.count && !(await this.prisma.notification.count({ where: { id, userId: uid } }))) throw new NotFoundException('Notification not found.');
    return { ok: true };
  }
  async readAll(uid: string) { await this.prisma.notification.updateMany({ where: { userId: uid, readAt: null }, data: { readAt: new Date() } }); return { ok: true }; }
}
