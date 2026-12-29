import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { needsWash, washMessage, washThreshold } from './care';

@Injectable()
export class LaundryService {
  constructor(private prisma: PrismaService, private storage: StorageService) {}

  private async owned(ws: string, ids: string[]) {
    const unique = [...new Set(ids)];
    if ((await this.prisma.item.count({ where: { id: { in: unique }, workspaceId: ws } })) !== unique.length) throw new NotFoundException('Some items were not found.');
    return unique;
  }
  private async card(r: any) {
    const img = r.images?.[0], k = img?.thumbnailUrl ?? img?.originalUrl;
    return { id: r.id, name: r.name, category: r.category, availability: r.availability, careMethod: r.careMethod, washAfterWears: r.washAfterWears, wearsSinceWash: r.wearsSinceWash,
      threshold: washThreshold(r), lastWashedAt: r.lastWashedAt, message: needsWash(r) ? washMessage(r.name, r.wearsSinceWash) : null, imageUrl: k ? await this.storage.signedUrl(k) : null };
  }

  async overview(ws: string) {
    const rows: any[] = await this.prisma.item.findMany({ where: { workspaceId: ws, processingStatus: 'processed', category: { not: 'unclassified' } }, include: { images: { take: 1 } }, orderBy: { name: 'asc' } });
    const cards = await Promise.all(rows.map((r) => this.card(r)));
    const by = (f: (r: any) => boolean) => cards.filter((_, i) => f(rows[i]));
    return { needsWash: by(needsWash), inLaundry: by((r) => r.availability === 'in_laundry'), unavailable: by((r) => !['clean', 'in_laundry'].includes(r.availability)),
      cleanCount: rows.filter((r) => r.availability === 'clean').length };
  }

  async setAvailability(ws: string, uid: string, ids: string[], availability: string) {
    const items = await this.owned(ws, ids);
    await this.prisma.$transaction([
      this.prisma.item.updateMany({ where: { id: { in: items }, workspaceId: ws }, data: { availability } }),
      this.prisma.auditLog.create({ data: { actorId: uid, workspaceId: ws, action: `item.availability:${availability}`, resourceType: 'item', resourceId: items.length === 1 ? items[0] : null } }),
    ]);
    return { updated: items.length };
  }

  /** A wash or dry clean resets the wear counter and returns the item to the closet. A repair only clears "damaged". */
  async log(ws: string, uid: string, b: { itemIds: string[]; kind: string; method?: string; notes?: string }) {
    const items = await this.owned(ws, b.itemIds), now = new Date();
    await this.prisma.$transaction([
      this.prisma.laundryLog.createMany({ data: items.map((itemId) => ({ workspaceId: ws, itemId, kind: b.kind, method: b.method ?? null, notes: b.notes ?? null, washedAt: now })) }),
      b.kind === 'repair'
        ? this.prisma.item.updateMany({ where: { id: { in: items }, workspaceId: ws, availability: 'damaged' }, data: { availability: 'clean' } })
        : this.prisma.item.updateMany({ where: { id: { in: items }, workspaceId: ws }, data: { wearsSinceWash: 0, lastWashedAt: now, availability: 'clean' } }),
      this.prisma.auditLog.create({ data: { actorId: uid, workspaceId: ws, action: `laundry.${b.kind}`, resourceType: 'item', resourceId: items.length === 1 ? items[0] : null } }),
    ]);
    return { updated: items.length };
  }

  async setCare(ws: string, itemId: string, b: { careMethod?: string | null; washAfterWears?: number | null }) {
    const r = await this.prisma.item.updateMany({ where: { id: itemId, workspaceId: ws }, data: b });
    if (!r.count) throw new NotFoundException('Item not found.');
    return { ok: true };
  }

  history(ws: string, itemId?: string) {
    return this.prisma.laundryLog.findMany({ where: { workspaceId: ws, ...(itemId ? { itemId } : {}) }, orderBy: { washedAt: 'desc' }, take: 100 });
  }
}
