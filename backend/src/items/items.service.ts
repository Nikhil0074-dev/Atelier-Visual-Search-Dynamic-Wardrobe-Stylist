import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { EmbeddingsService } from '../ai/embeddings.service';

// Trust file signatures, not the client-sent MIME type or extension.
function sniff(b: Buffer): { mime: string; ext: string } | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

@Injectable()
export class ItemsService {
  constructor(private prisma: PrismaService, private storage: StorageService, @InjectQueue('item-processing') private queue: Queue, private emb: EmbeddingsService) {}

  async ingest(workspaceId: string, actorId: string, file: Express.Multer.File) {
    const kind = sniff(file.buffer);
    if (!kind) return { filename: file.originalname, status: 'rejected', reason: 'Unsupported file. Use JPEG, PNG or WebP.' };
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const dup = await this.prisma.itemImage.findFirst({ where: { checksum, item: { workspaceId } }, select: { itemId: true } });
    if (dup) return { filename: file.originalname, status: 'duplicate', itemId: dup.itemId };

    const itemId = randomUUID();
    const key = `${workspaceId}/${itemId}/original.${kind.ext}`;
    await this.storage.put(key, file.buffer, kind.mime);
    await this.prisma.$transaction([
      this.prisma.item.create({ data: { id: itemId, workspaceId, name: file.originalname.replace(/\.[^.]+$/, '').slice(0, 80) || 'Untitled item', category: 'unclassified' } }),
      this.prisma.itemImage.create({ data: { itemId, originalUrl: key, checksum } }),
      this.prisma.auditLog.create({ data: { actorId, workspaceId, action: 'item.upload', resourceType: 'item', resourceId: itemId } }),
    ]);
    await this.queue.add('process', { itemId, workspaceId }, { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 100, removeOnFail: 500 });
    return { filename: file.originalname, status: 'queued', itemId };
  }

  async list(workspaceId: string, page = 1, limit = 40, f: { category?: string; color?: string; q?: string } = {}) {
    const where: any = { workspaceId, ...(f.category ? { category: f.category } : {}), ...(f.color ? { colorPrimary: { equals: f.color, mode: 'insensitive' } } : {}), ...(f.q ? { name: { contains: f.q, mode: 'insensitive' } } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.item.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { images: { take: 1 } } }),
      this.prisma.item.count({ where }),
    ]);
    const items = await Promise.all(rows.map(async ({ images, ...it }: any) => {
      const img = images[0];
      const key = img?.thumbnailUrl ?? (['queued', 'processing'].includes(it.processingStatus) ? null : img?.originalUrl); // the upload is replaced mid-processing, so its link would 404
      return { ...it, imageUrl: key ? await this.storage.signedUrl(key) : null, qualityScore: img?.qualityScore ?? null };
    }));
    return { items, total, page, limit };
  }

  async get(workspaceId: string, id: string) {
    const it = await this.prisma.item.findFirst({ where: { id, workspaceId }, include: { images: true } });
    if (!it) throw new NotFoundException('Item not found.');
    const img = it.images[0];
    return { ...it, images: undefined, processedUrl: img?.processedUrl ? await this.storage.signedUrl(img.processedUrl) : null, originalUrl: img ? await this.storage.signedUrl(img.originalUrl) : null };
  }

  async remove(workspaceId: string, actorId: string, id: string) {
    const it = await this.prisma.item.findFirst({ where: { id, workspaceId }, include: { images: true } });
    if (!it) throw new NotFoundException('Item not found.');
    for (const i of it.images) for (const k of [i.originalUrl, i.processedUrl, i.thumbnailUrl]) if (k) await this.storage.remove(k);
    await this.emb.deletePoint(id).catch(() => {});
    await this.prisma.$transaction([
      this.prisma.item.delete({ where: { id } }),
      this.prisma.auditLog.create({ data: { actorId, workspaceId, action: 'item.delete', resourceType: 'item', resourceId: id } }),
    ]);
    return { ok: true };
  }

  /** Manual correction. Edited fields are marked 'user' so later AI runs never silently overwrite them. */
  async update(workspaceId: string, actorId: string, id: string, patch: Record<string, unknown>) {
    const it = await this.prisma.item.findFirst({ where: { id, workspaceId } });
    if (!it) throw new NotFoundException('Item not found.');
    const attrSource: Record<string, string> = { ...((it.attrSource as object) ?? {}) };
    for (const k of Object.keys(patch)) attrSource[k] = 'user';
    const updated = await this.prisma.item.update({ where: { id }, data: { ...patch, attrSource, ...(it.processingNote === 'Attributes need your review.' ? { processingNote: null } : {}) } }); // editing is the review
    await this.emb.syncPayload(updated).catch(() => {});
    await this.prisma.outfitEdge.deleteMany({ where: { workspaceId, OR: [{ itemAId: id }, { itemBId: id }] } });
    await this.prisma.auditLog.create({ data: { actorId, workspaceId, action: 'item.update', resourceType: 'item', resourceId: id } });
    return updated;
  }

  /** Re-cut the background inside a user-chosen area. Everything the user or model already decided stays; only the cutout, color (unless set by hand) and embedding change. */
  async recrop(ws: string, actor: string, id: string, crop: { x: number; y: number; w: number; h: number }) {
    const it = await this.prisma.item.findFirst({ where: { id, workspaceId: ws }, include: { images: { take: 1 } } });
    if (!it || !it.images[0]) throw new NotFoundException('Item not found.');
    if (['queued', 'processing'].includes(it.processingStatus)) throw new ConflictException('This item is still being processed. Try again in a moment.');
    await this.prisma.$transaction([
      this.prisma.item.update({ where: { id }, data: { processingStatus: 'queued', processingNote: null } }),
      this.prisma.auditLog.create({ data: { actorId: actor, workspaceId: ws, action: 'item.recrop', resourceType: 'item', resourceId: id } }),
    ]);
    await this.queue.add('process', { itemId: id, workspaceId: ws, crop }, { attempts: 2, backoff: { type: 'exponential', delay: 3000 }, removeOnComplete: 100, removeOnFail: 500 });
    return { status: 'queued' };
  }

  /** One photo, several garments: the existing item keeps the first piece, every other piece becomes a new item that goes through the full pipeline. */
  async split(ws: string, actor: string, id: string) {
    const it = await this.prisma.item.findFirst({ where: { id, workspaceId: ws }, include: { images: { take: 1 } } });
    if (!it || !it.images[0]) throw new NotFoundException('Item not found.');
    if (['queued', 'processing'].includes(it.processingStatus)) throw new ConflictException('This item is still being processed. Try again in a moment.');
    const img = it.images[0], original = await this.storage.get(img.originalUrl), det = await this.emb.detect(original);
    if (!det.ok) throw new BadRequestException(det.reason);
    if (det.boxes.length < 2) throw new BadRequestException('Only one item was found in this photo.');
    const boxes = det.boxes.slice(0, 8), opts = { attempts: 2, backoff: { type: 'exponential', delay: 3000 }, removeOnComplete: 100, removeOnFail: 500 } as const;
    // Every piece keeps only its own region as its original photo, so splitting a piece again finds one garment, not the whole scene.
    const pieces = await Promise.all(boxes.map((b) => this.emb.cropPhoto(original, b)));
    const fresh: string[] = [];
    for (let i = 1; i < boxes.length; i++) {
      const nid = randomUUID(), key = `${ws}/${nid}/original-clean.jpg`;
      await this.storage.put(key, pieces[i], 'image/jpeg');
      await this.prisma.$transaction([
        this.prisma.item.create({ data: { id: nid, workspaceId: ws, name: `piece ${i + 1} of ${it.name}`.slice(0, 80), category: 'unclassified' } }),
        this.prisma.itemImage.create({ data: { itemId: nid, originalUrl: key, checksum: img.checksum } }),
      ]);
      await this.queue.add('process', { itemId: nid, workspaceId: ws }, opts); fresh.push(nid);
    }
    const firstKey = `${ws}/${id}/original-split.jpg`; await this.storage.put(firstKey, pieces[0], 'image/jpeg');
    await this.prisma.$transaction([
      this.prisma.itemImage.update({ where: { id: img.id }, data: { originalUrl: firstKey } }),
      this.prisma.item.update({ where: { id }, data: { processingStatus: 'queued', processingNote: null } }),
      this.prisma.auditLog.create({ data: { actorId: actor, workspaceId: ws, action: 'item.split', resourceType: 'item', resourceId: id } }),
    ]);
    await this.storage.remove(img.originalUrl).catch(() => {});
    await this.queue.add('process', { itemId: id, workspaceId: ws, crop: { x: 0, y: 0, w: 1, h: 1 } }, opts); // re-cut only: keeps the item's attributes
    return { pieces: boxes.length, items: [id, ...fresh] };
  }

  assertBatch(files: Express.Multer.File[]) { if (!files?.length) throw new BadRequestException('Attach at least one image.'); }
}
