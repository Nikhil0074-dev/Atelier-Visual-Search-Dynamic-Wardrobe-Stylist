import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { buildCapsule, weatherFromRange } from './capsule';

export type CapsuleReq = { destination?: string; days: number; minC: number; maxC: number; rain: boolean; occasions: string[]; luggage: 'carry-on' | 'checked' };
const BUDGET = { 'carry-on': 10, checked: 16 } as const;

@Injectable()
export class CapsuleService {
  constructor(private prisma: PrismaService, private storage: StorageService) {}

  private async cards(ws: string, ids: string[]) {
    const rows = await this.prisma.item.findMany({ where: { id: { in: ids }, workspaceId: ws }, include: { images: { take: 1 } } });
    return Promise.all(rows.map(async (r) => { const img = r.images[0], k = img?.thumbnailUrl ?? img?.originalUrl;
      return { id: r.id, name: r.name, category: r.category, imageUrl: k ? await this.storage.signedUrl(k) : null }; }));
  }

  async generate(ws: string, b: CapsuleReq) {
    const rows = await this.prisma.item.findMany({ where: { workspaceId: ws, availability: 'clean', processingStatus: 'processed', category: { not: 'unclassified' } } });
    const items = rows.map((r) => ({ id: r.id, name: r.name, category: r.category, colorHex: r.colorHex, pattern: r.pattern, material: r.material, fit: r.fit, style: r.style, formality: r.formality, warmth: r.warmth }));
    const r = buildCapsule({ items, days: b.days, budget: BUDGET[b.luggage], weather: weatherFromRange(b.minC, b.maxC, b.rain), occasions: b.occasions });
    const saved = await this.prisma.capsule.create({ data: { workspaceId: ws, destination: b.destination ?? null, days: b.days, config: b as any, itemIds: r.itemIds, schedule: r.schedule as any } });
    return { id: saved.id, ...r, items: await this.cards(ws, r.itemIds) };
  }
  async get(ws: string, id: string) {
    const c = await this.prisma.capsule.findFirst({ where: { id, workspaceId: ws } });
    if (!c) throw new NotFoundException('Capsule not found.');
    return { id: c.id, destination: c.destination, days: c.days, config: c.config, schedule: c.schedule, items: await this.cards(ws, c.itemIds) };
  }
  list(ws: string) { return this.prisma.capsule.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, destination: true, days: true, createdAt: true } }); }
  async remove(ws: string, id: string) { const r = await this.prisma.capsule.deleteMany({ where: { id, workspaceId: ws } }); if (!r.count) throw new NotFoundException('Capsule not found.'); return { ok: true }; }
}
