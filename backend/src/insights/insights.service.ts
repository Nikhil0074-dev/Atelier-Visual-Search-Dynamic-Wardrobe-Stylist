import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { buildHeatmap } from '../compatibility/heatmap';
import { costPerWear, gapAnalysis, palette, styleEvolution, unusedItems } from './analytics';

@Injectable()
export class InsightsService {
  constructor(private prisma: PrismaService, private storage: StorageService) {}
  private items(ws: string): Promise<any[]> { return this.prisma.item.findMany({ where: { workspaceId: ws, processingStatus: 'processed', category: { not: 'unclassified' } } }); }
  /** Wear counts come from ItemWearLog, the source of truth; Item.timesWorn is only a cache. */
  private async wears(ws: string) {
    const g = await this.prisma.itemWearLog.groupBy({ by: ['itemId'], where: { workspaceId: ws }, _count: { _all: true }, _max: { wornOn: true } });
    return new Map<string, { n: number; last: Date | null }>(g.map((x: any) => [x.itemId, { n: x._count._all, last: x._max.wornOn }] as [string, { n: number; last: Date | null }]));
  }

  async costPerWear(ws: string) {
    const [items, w] = await Promise.all([this.items(ws), this.wears(ws)]);
    const rows = items.filter((i) => i.price != null).map((i) => ({ id: i.id, name: i.name, price: Number(i.price), wears: w.get(i.id)?.n ?? 0,
      costPerWear: costPerWear(Number(i.price), w.get(i.id)?.n ?? 0) }));
    rows.sort((a, b) => (a.costPerWear ?? Infinity) - (b.costPerWear ?? Infinity));
    return { items: rows, missingPrice: items.length - rows.length, note: 'Prices are the values you entered. Items never worn show no cost per wear.' };
  }
  async unused(ws: string, days: number) {
    const [items, w] = await Promise.all([this.items(ws), this.wears(ws)]);
    return unusedItems(items.map((i) => ({ id: i.id, name: i.name, category: i.category, createdAt: i.createdAt, lastWornAt: w.get(i.id)?.last ?? null })), days)
      .map((i) => ({ id: i.id, name: i.name, category: i.category, daysSince: i.daysSince, neverWorn: i.neverWorn }));
  }
  async gaps(ws: string) {
    const counts: Record<string, number> = {};
    for (const i of await this.items(ws)) counts[i.category] = (counts[i.category] ?? 0) + 1;
    return { counts, suggestions: gapAnalysis(counts) };
  }
  async colors(ws: string) { return palette(await this.items(ws)); }
  async styleEvolution(ws: string) {
    const since = new Date(Date.now() - 365 * 864e5);
    const logs = await this.prisma.itemWearLog.findMany({ where: { workspaceId: ws, wornOn: { gte: since } } });
    const items = await this.prisma.item.findMany({ where: { id: { in: [...new Set(logs.map((l) => l.itemId))] } }, select: { id: true, style: true } });
    const st = new Map(items.map((i) => [i.id, i.style]));
    return styleEvolution(logs.map((l) => ({ wornOn: l.wornOn, styles: st.get(l.itemId) ?? [] })));
  }
  /** Pairwise compatibility between the pieces that can actually be worn together, for the 40 most recent items. */
  async compatibility(ws: string) {
    const rows: any[] = await this.prisma.item.findMany({ where: { workspaceId: ws, processingStatus: 'processed', category: { not: 'unclassified' } }, orderBy: { createdAt: 'desc' }, take: 40, include: { images: { take: 1 } } });
    const h = buildHeatmap(rows.map((r) => ({ id: r.id, name: r.name, category: r.category, colorHex: r.colorHex, pattern: r.pattern, material: r.material, fit: r.fit, style: r.style, formality: r.formality, warmth: r.warmth })));
    const urls = new Map<string, string | null>();
    await Promise.all(rows.map(async (r) => { const i = r.images[0], k = i?.thumbnailUrl ?? i?.originalUrl; urls.set(r.id, k ? await this.storage.signedUrl(k) : null); }));
    return { ...h, items: h.items.map((i) => ({ ...i, imageUrl: urls.get(i.id) ?? null })) };
  }
  async overview(ws: string) {
    const [items, w] = await Promise.all([this.items(ws), this.wears(ws)]);
    const ranked = items.map((i) => ({ id: i.id, name: i.name, wears: w.get(i.id)?.n ?? 0 })).sort((a, b) => b.wears - a.wears);
    const worn = ranked.filter((r) => r.wears > 0);
    return { itemCount: items.length, totalWears: worn.reduce((s, r) => s + r.wears, 0), mostWorn: worn[0] ?? null,
      leastWorn: ranked.length ? ranked[ranked.length - 1] : null, neverWorn: ranked.filter((r) => r.wears === 0).length };
  }
}
