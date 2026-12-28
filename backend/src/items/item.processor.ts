import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { EmbeddingsService } from '../ai/embeddings.service';
import { ExtractionService } from '../ai/extraction.service';

@Processor('item-processing', { concurrency: 2 })
export class ItemProcessor extends WorkerHost {
  private log = new Logger('ItemProcessor');
  constructor(private prisma: PrismaService, private storage: StorageService, private emb: EmbeddingsService, private extraction: ExtractionService) { super(); }

  async process(job: Job<{ itemId: string; workspaceId: string; crop?: { x: number; y: number; w: number; h: number } }>) {
    const { itemId, workspaceId, crop } = job.data; // a crop job only re-cuts an existing item; a job without one runs the whole pipeline
    const image = await this.prisma.itemImage.findFirstOrThrow({ where: { itemId } });
    await this.prisma.item.update({ where: { id: itemId }, data: { processingStatus: 'processing' } });

    // 1. Segment and clean the photo
    const original = await this.storage.get(image.originalUrl);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(original)]), 'original');
    if (crop) for (const [k, v] of Object.entries(crop)) form.append(`crop_${k}`, String(v));
    const res = await fetch(`${process.env.AI_SERVICE_URL}/process`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`AI service returned ${res.status}`);
    const out = await res.json();
    if (out.original_clean && !crop) { // replace the upload with a metadata-free copy (removes EXIF/GPS)
      const clean = `${workspaceId}/${itemId}/original-clean.jpg`;
      await this.storage.put(clean, Buffer.from(out.original_clean, 'base64'), 'image/jpeg');
      await this.prisma.itemImage.update({ where: { id: image.id }, data: { originalUrl: clean } });
      if (image.originalUrl !== clean) await this.storage.remove(image.originalUrl).catch(() => {});
    }
    if (!out.ok) {
      if (crop) { // a bad crop must never destroy a good item: keep the previous cutout
        await this.prisma.item.update({ where: { id: itemId }, data: image.processedUrl ? { processingStatus: 'processed', processingNote: `That crop could not be used: ${out.reason}` } : { processingStatus: 'rejected', processingNote: out.reason } });
        return;
      }
      await this.prisma.item.update({ where: { id: itemId }, data: { processingStatus: 'rejected', processingNote: out.reason } });
      return;
    }
    const base = `${workspaceId}/${itemId}`;
    const png = Buffer.from(out.processed, 'base64');
    await this.storage.put(`${base}/processed.png`, png, 'image/png');
    await this.storage.put(`${base}/thumb.webp`, Buffer.from(out.thumbnail, 'base64'), 'image/webp');
    await this.prisma.itemImage.update({ where: { id: image.id }, data: { processedUrl: `${base}/processed.png`, thumbnailUrl: `${base}/thumb.webp`, qualityScore: out.quality, width: out.width, height: out.height } });

    // 2. Measured color + CLIP embedding (failures here retry the job)
    const colors = await this.emb.colors(png);
    const embedding = await this.emb.embedImage(png);

    if (crop) { // re-cut only: keep what the user or model already decided, refresh what depends on the picture
      const cur: any = await this.prisma.item.findUniqueOrThrow({ where: { id: itemId } }), src = (cur.attrSource ?? {}) as Record<string, string>;
      const data: Record<string, unknown> = { processingStatus: 'processed', processingNote: Object.keys(src).length ? null : cur.processingNote };
      if (colors[0] && src.colorHex !== 'user') data.colorHex = colors[0].hex;
      const item = await this.prisma.item.update({ where: { id: itemId }, data });
      await this.emb.index(item, embedding);
      await this.prisma.itemEmbedding.deleteMany({ where: { itemId } });
      await this.prisma.itemEmbedding.create({ data: { itemId, modelName: embedding.model, modelVersion: embedding.pretrained, dimension: embedding.dimension, qdrantPointId: itemId } });
      return;
    }

    // 3. Attribute extraction (failure is tolerated: the item is flagged for manual review)
    let attrs: Awaited<ReturnType<ExtractionService['extract']>> | null = null;
    try { attrs = await this.extraction.extract(png, colors[0]); } catch (e: any) { this.log.warn(`extraction failed for ${itemId}: ${e.message}`); }

    const data: Record<string, unknown> = { processingStatus: 'processed', processingNote: attrs ? null : 'Attributes need your review.' };
    if (attrs) {
      Object.assign(data, {
        name: attrs.name, category: attrs.category, subcategory: attrs.subcategory, colorPrimary: attrs.color.primary,
        pattern: attrs.pattern, material: attrs.material, fit: attrs.fit, style: attrs.style, season: attrs.season,
        formality: attrs.formality, warmth: attrs.warmth, brand: attrs.brand, aiConfidence: attrs.confidence,
        attrSource: Object.fromEntries(['name','category','subcategory','colorPrimary','colorHex','pattern','fit','style','season','formality','warmth','brand']
          .map((k) => [k, 'ai']).concat([['material', 'estimated']])),
      });
    } else if (colors[0]) data.colorPrimary = colors[0].name;
    data.colorHex = colors[0]?.hex ?? attrs?.color.hex; // measured color wins over the model's guess

    const item = await this.prisma.item.update({ where: { id: itemId }, data });
    await this.emb.index(item, embedding);
    await this.prisma.itemEmbedding.deleteMany({ where: { itemId } });
    await this.prisma.itemEmbedding.create({ data: { itemId, modelName: embedding.model, modelVersion: embedding.pretrained, dimension: embedding.dimension, qdrantPointId: itemId } });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job, err: Error) {
    this.log.warn(`job ${job.id} attempt ${job.attemptsMade} failed: ${err.message}`);
    if (job.attemptsMade >= (job.opts.attempts ?? 1))
      await this.prisma.item.update({ where: { id: job.data.itemId }, data: job.data.crop ? { processingStatus: 'processed', processingNote: 'Re-cutting failed. The previous cutout was kept; try again.' } : { processingStatus: 'failed', processingNote: 'Processing failed. Try uploading again.' } }).catch(() => {});
  }
}
