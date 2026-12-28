import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { EmbeddingsService } from '../ai/embeddings.service';
import { isImage } from '../search/image';
import { compareOutfits } from './compare';

export type NewEntry = { itemIds: string[]; outfitId?: string; date?: Date; note?: string; occasion?: string; rating?: number };

@Injectable()
export class JournalService {
  constructor(private prisma: PrismaService, private storage: StorageService, private emb: EmbeddingsService) {}

  /** Records what was actually worn. Items count as worn everywhere (cost per wear, laundry, repetition, taste). */
  async create(ws: string, uid: string, b: NewEntry, photo?: Buffer) {
    const ids = [...new Set(b.itemIds)];
    if ((await this.prisma.item.count({ where: { id: { in: ids }, workspaceId: ws } })) !== ids.length) throw new NotFoundException('Some items were not found.');
    if (b.outfitId && !(await this.prisma.outfit.count({ where: { id: b.outfitId, workspaceId: ws } }))) throw new NotFoundException('Outfit not found.');
    if (photo && !isImage(photo)) throw new BadRequestException('Unsupported photo. Use JPEG, PNG or WebP.');

    const id = randomUUID(), wornOn = b.date ?? new Date(), photoKey = photo ? `${ws}/journal/${id}.jpg` : null;
    if (photo) await this.storage.put(photoKey!, await this.emb.sanitize(photo), 'image/jpeg'); // never stored unsanitized: if cleaning fails, the request fails
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.journalEntry.create({ data: { id, workspaceId: ws, userId: uid, wornOn, photoKey, note: b.note ?? null, occasion: b.occasion ?? null, rating: b.rating ?? null, outfitId: b.outfitId ?? null, itemIds: ids } });
        await tx.itemWearLog.createMany({ data: ids.map((itemId) => ({ workspaceId: ws, itemId, wearLogId: `journal:${id}`, wornOn })) });
        await tx.item.updateMany({ where: { id: { in: ids } }, data: { timesWorn: { increment: 1 }, wearsSinceWash: { increment: 1 } } });
        await tx.item.updateMany({ where: { id: { in: ids }, OR: [{ lastWornAt: null }, { lastWornAt: { lt: wornOn } }] }, data: { lastWornAt: wornOn } });
        await tx.auditLog.create({ data: { actorId: uid, workspaceId: ws, action: 'journal.create', resourceType: 'journal', resourceId: id } });
      });
    } catch (e) { if (photoKey) await this.storage.remove(photoKey).catch(() => {}); throw e; }
    return (await this.hydrate(ws, uid, [id]))[0];
  }

  private async hydrate(ws: string, uid: string, only?: string[]) {
    const entries: any[] = await this.prisma.journalEntry.findMany({ where: { workspaceId: ws, userId: uid, ...(only ? { id: { in: only } } : {}) }, orderBy: { wornOn: 'desc' }, take: 50 });
    const outfits: any[] = await this.prisma.outfit.findMany({ where: { id: { in: entries.map((e) => e.outfitId).filter(Boolean) }, workspaceId: ws }, include: { items: { select: { itemId: true } } } });
    // names are needed for what was worn AND for suggested pieces that were skipped
    const itemIds = [...new Set([...entries.flatMap((e) => e.itemIds), ...outfits.flatMap((o) => o.items.map((i: any) => i.itemId))])];
    const rows: any[] = await this.prisma.item.findMany({ where: { id: { in: itemIds }, workspaceId: ws }, include: { images: { take: 1 } } });
    const byItem = new Map<string, any>(rows.map((r: any) => [r.id, r])), name = (id: string) => byItem.get(id)?.name ?? 'a deleted item';
    const card = async (id: string) => { const r = byItem.get(id); if (!r) return null; const img = r.images[0], k = img?.thumbnailUrl ?? img?.originalUrl;
      return { id, name: r.name, category: r.category, imageUrl: k ? await this.storage.signedUrl(k) : null }; };
    return Promise.all(entries.map(async (e) => {
      const o = outfits.find((x) => x.id === e.outfitId), c = o ? compareOutfits(o.items.map((i: any) => i.itemId), e.itemIds) : null;
      return { id: e.id, wornOn: e.wornOn, note: e.note, occasion: e.occasion, rating: e.rating, outfitId: e.outfitId,
        photoUrl: e.photoKey ? await this.storage.signedUrl(e.photoKey) : null, items: (await Promise.all(e.itemIds.map(card))).filter(Boolean),
        comparison: c && { match: c.match, recommendedOnly: c.recommendedOnly.map(name), actualOnly: c.actualOnly.map(name) } };
    }));
  }

  async list(ws: string, uid: string) {
    const entries = await this.hydrate(ws, uid);
    const scored = entries.filter((e) => e.comparison);
    return { entries, followRate: scored.length ? Math.round(scored.reduce((s, e) => s + e.comparison!.match, 0) / scored.length) : null, compared: scored.length };
  }

  async update(ws: string, uid: string, id: string, p: { note?: string; rating?: number; occasion?: string }) {
    const r = await this.prisma.journalEntry.updateMany({ where: { id, workspaceId: ws, userId: uid }, data: p });
    if (!r.count) throw new NotFoundException('Entry not found.');
    return (await this.hydrate(ws, uid, [id]))[0];
  }

  /** Deleting an entry removes its photo and takes the wears back out of every count. */
  async remove(ws: string, uid: string, id: string) {
    const e = await this.prisma.journalEntry.findFirst({ where: { id, workspaceId: ws, userId: uid } });
    if (!e) throw new NotFoundException('Entry not found.');
    if (e.photoKey) await this.storage.remove(e.photoKey);
    await this.prisma.$transaction(async (tx) => {
      await tx.itemWearLog.deleteMany({ where: { wearLogId: `journal:${id}`, workspaceId: ws } });
      await tx.item.updateMany({ where: { id: { in: e.itemIds }, timesWorn: { gt: 0 } }, data: { timesWorn: { decrement: 1 } } });
      await tx.item.updateMany({ where: { id: { in: e.itemIds }, wearsSinceWash: { gt: 0 } }, data: { wearsSinceWash: { decrement: 1 } } });
      for (const itemId of e.itemIds) { const m = await tx.itemWearLog.aggregate({ where: { itemId }, _max: { wornOn: true } }); await tx.item.updateMany({ where: { id: itemId }, data: { lastWornAt: m._max.wornOn } }); }
      await tx.journalEntry.delete({ where: { id } });
    });
    return { ok: true };
  }
}
