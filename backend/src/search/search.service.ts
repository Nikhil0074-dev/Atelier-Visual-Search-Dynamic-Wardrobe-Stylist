import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { EmbeddingsService } from '../ai/embeddings.service';
import { QdrantService } from '../ai/qdrant.service';
import { THRESHOLDS, fuse, keywordScore, normalize, verdict } from './ranking';
import { isImage } from './image';

export type SearchOpts = { query?: string; category?: string; color?: string; limit?: number };
const TOP_K = 50;

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService, private storage: StorageService, private emb: EmbeddingsService, private qdrant: QdrantService) {}

  /** Cut the garment out of a reference photo. If that fails, fall back to the raw image and say so. */
  private async reference(buf: Buffer) {
    if (!isImage(buf)) throw new BadRequestException('Unsupported file. Use JPEG, PNG or WebP.');
    const seg = await this.emb.segment(buf);
    return seg.ok ? { png: Buffer.from(seg.processed!, 'base64'), note: null as string | null }
                  : { png: buf, note: `Background removal skipped: ${seg.reason}` };
  }

  private async present(rows: any[], extra: (r: any) => object) {
    return Promise.all(rows.map(async (r) => {
      const img = r.images?.[0]; const key = img?.thumbnailUrl ?? img?.originalUrl;
      return { id: r.id, name: r.name, category: r.category, colorPrimary: r.colorPrimary, colorHex: r.colorHex,
        imageUrl: key ? await this.storage.signedUrl(key) : null, ...extra(r) };
    }));
  }

  async run(ws: string, uid: string, kind: 'visual' | 'text' | 'hybrid', file: Buffer | undefined, o: SearchOpts) {
    const query = o.query?.trim();
    if (!file && !query) throw new BadRequestException('Provide an image, a text query, or both.');
    const img = new Map<string, number>(), txt = new Map<string, number>();
    let note: string | null = null;
    if (file) {
      const ref = await this.reference(file); note = ref.note;
      (await this.qdrant.search((await this.emb.embedImage(ref.png)).vector, ws, TOP_K, o.category)).forEach((h) => img.set(h.id, h.score));
    }
    if (query) (await this.qdrant.search((await this.emb.embedText(query)).vector, ws, TOP_K, o.category)).forEach((h) => txt.set(h.id, h.score));

    const ids = [...new Set([...img.keys(), ...txt.keys()])];
    const rows: any[] = await this.prisma.item.findMany({
      where: { id: { in: ids }, workspaceId: ws, ...(o.category ? { category: o.category } : {}) }, include: { images: { take: 1 } },
    });
    const byId = new Map<string, any>(rows.map((r: any) => [r.id, r] as [string, any]));
    const kw = query ? new Map<string, number>(rows.map((r: any) => [r.id, keywordScore(query, r)] as [string, number])) : undefined;
    const ranked = fuse({ img: file && img.size ? normalize(img) : undefined, txt: query && txt.size ? normalize(txt) : undefined, kw }, [...byId.keys()])
      .filter((x) => !o.color || (byId.get(x.id)!.colorPrimary ?? '').toLowerCase().includes(o.color.toLowerCase()))
      .slice(0, o.limit ?? 12);

    const items = await this.present(ranked.map((x) => byId.get(x.id)), (r) => ({
      relevance: +ranked.find((x) => x.id === r.id)!.score.toFixed(3),
      similarity: img.has(r.id) ? +img.get(r.id)!.toFixed(3) : null, // raw CLIP cosine, image to image only
    }));
    await this.prisma.searchHistory.create({ data: { workspaceId: ws, userId: uid, kind, query: query ?? null } });
    return { items, note };
  }

  /** "Do I already own this?" Uses raw image similarity, never the fused score, so thresholds mean something. */
  async duplicateCheck(ws: string, uid: string, file: Buffer, category?: string) {
    const ref = await this.reference(file);
    const hits = await this.qdrant.search((await this.emb.embedImage(ref.png)).vector, ws, 5, category);
    const rows: any[] = await this.prisma.item.findMany({ where: { id: { in: hits.map((h) => h.id) }, workspaceId: ws }, include: { images: { take: 1 } } });
    const byId = new Map<string, any>(rows.map((r: any) => [r.id, r] as [string, any]));
    const scored = hits.filter((h) => byId.has(h.id));
    const v = verdict(scored[0]?.score);
    const top = scored[0] && byId.get(scored[0].id);
    const message = { likely_duplicate: `You may already own this. Closest match: "${top?.name}".`,
      similar: `You own something similar: "${top?.name}". Check it before buying.`, unique: 'Nothing close in your wardrobe.' }[v];
    const matches = await this.present(scored.map((h) => byId.get(h.id)), (r) => ({ similarity: +scored.find((h) => h.id === r.id)!.score.toFixed(3) }));
    await this.prisma.searchHistory.create({ data: { workspaceId: ws, userId: uid, kind: 'duplicate', query: null } });
    return { verdict: v, message, matches, note: ref.note, thresholds: THRESHOLDS, calibrated: false };
  }

  history(ws: string, uid: string) {
    return this.prisma.searchHistory.findMany({ where: { workspaceId: ws, userId: uid }, orderBy: { createdAt: 'desc' }, take: 20 });
  }
}
