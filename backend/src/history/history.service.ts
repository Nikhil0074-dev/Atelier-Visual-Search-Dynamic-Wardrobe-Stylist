import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { needsWash, washMessage } from '../laundry/care';

@Injectable()
export class HistoryService {
  constructor(private prisma: PrismaService) {}

  async log(ws: string, uid: string, outfitId: string, b: { date?: Date; occasion?: string; feedback?: number }) {
    const outfit = await this.prisma.outfit.findFirst({ where: { id: outfitId, workspaceId: ws }, include: { items: true } });
    if (!outfit) throw new NotFoundException('Outfit not found.');
    const wornOn = b.date ?? new Date(), ids = outfit.items.map((i) => i.itemId);
    const res = await this.prisma.$transaction(async (tx) => {
      const wl = await tx.wearLog.create({ data: { userId: uid, outfitId, wornOn, occasion: b.occasion ?? outfit.occasion, feedback: b.feedback ?? null, ...(outfit.weather ? { weather: outfit.weather as any } : {}) } });
      await tx.itemWearLog.createMany({ data: ids.map((itemId) => ({ workspaceId: ws, itemId, wearLogId: wl.id, wornOn })) });
      await tx.item.updateMany({ where: { id: { in: ids } }, data: { timesWorn: { increment: 1 }, wearsSinceWash: { increment: 1 } } });
      await tx.item.updateMany({ where: { id: { in: ids }, OR: [{ lastWornAt: null }, { lastWornAt: { lt: wornOn } }] }, data: { lastWornAt: wornOn } });
      return { id: wl.id };
    });
    const rows: any[] = await this.prisma.item.findMany({ where: { id: { in: ids }, workspaceId: ws } });
    return { ...res, needsWash: rows.filter(needsWash).map((r) => ({ id: r.id, name: r.name, message: washMessage(r.name, r.wearsSinceWash) })) };
  }

  list(ws: string) {
    return this.prisma.wearLog.findMany({ where: { outfit: { workspaceId: ws } }, orderBy: { wornOn: 'desc' }, take: 50,
      include: { outfit: { select: { id: true, name: true, type: true, items: { select: { itemId: true } } } } } });
  }

  /** Correct a mistaken log: reverses counts and recomputes last-worn from what remains. */
  async undo(ws: string, id: string) {
    const wl = await this.prisma.wearLog.findFirst({ where: { id, outfit: { workspaceId: ws } } });
    if (!wl) throw new NotFoundException('Wear record not found.');
    const rows = await this.prisma.itemWearLog.findMany({ where: { wearLogId: id, workspaceId: ws } }), ids = rows.map((r) => r.itemId);
    await this.prisma.$transaction(async (tx) => {
      await tx.itemWearLog.deleteMany({ where: { wearLogId: id } });
      await tx.item.updateMany({ where: { id: { in: ids }, timesWorn: { gt: 0 } }, data: { timesWorn: { decrement: 1 } } });
      await tx.item.updateMany({ where: { id: { in: ids }, wearsSinceWash: { gt: 0 } }, data: { wearsSinceWash: { decrement: 1 } } });
      for (const itemId of ids) {
        const m = await tx.itemWearLog.aggregate({ where: { itemId }, _max: { wornOn: true } });
        await tx.item.update({ where: { id: itemId }, data: { lastWornAt: m._max.wornOn } });
      }
      await tx.wearLog.delete({ where: { id } });
    });
    return { ok: true };
  }

  feedback(ws: string, uid: string, b: { itemIds: string[]; outfitType?: string; occasion?: string; kind: string; rating?: number; reason?: string }) {
    return this.prisma.feedback.create({ data: { workspaceId: ws, userId: uid, ...b }, select: { id: true } });
  }
}
