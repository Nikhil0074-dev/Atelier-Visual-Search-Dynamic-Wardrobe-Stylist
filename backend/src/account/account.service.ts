import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { QdrantService } from '../ai/qdrant.service';

@Injectable()
export class AccountService {
  constructor(private prisma: PrismaService, private storage: StorageService, private qdrant: QdrantService) {}

  /** Everything we hold about the user. Image links are signed and expire in one hour. */
  async export(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, name: true, createdAt: true } });
    const workspaces = await this.prisma.workspace.findMany({ where: { members: { some: { userId } } } });
    const out = [];
    for (const w of workspaces) {
      const items = await this.prisma.item.findMany({ where: { workspaceId: w.id }, include: { images: true } });
      out.push({ id: w.id, name: w.name,
        items: await Promise.all(items.map(async ({ images, ...i }: any) => ({ ...i, price: i.price == null ? null : Number(i.price),
          imageUrl: images[0]?.processedUrl ? await this.storage.signedUrl(images[0].processedUrl, 3600) : null }))),
        outfits: await this.prisma.outfit.findMany({ where: { workspaceId: w.id }, include: { items: true, wearLogs: true } }),
        itemWearLogs: await this.prisma.itemWearLog.findMany({ where: { workspaceId: w.id } }),
        capsules: await this.prisma.capsule.findMany({ where: { workspaceId: w.id } }),
        laundryLogs: await this.prisma.laundryLog.findMany({ where: { workspaceId: w.id } }),
        shareFeedback: (await this.prisma.shareFeedback.findMany({ where: { workspaceId: w.id } })).map(({ voterId, ...f }: any) => f), // what friends said; voter ids are not exported
        shares: (await this.prisma.share.findMany({ where: { workspaceId: w.id } })).map(({ tokenHash, ...s }: any) => s), // the link itself is never stored, only its hash
        journal: await Promise.all((await this.prisma.journalEntry.findMany({ where: { workspaceId: w.id } })).map(async (j: any) => ({ ...j, photoUrl: j.photoKey ? await this.storage.signedUrl(j.photoKey, 3600) : null }))) });
    }
    return { exportedAt: new Date().toISOString(), user, preferences: await this.prisma.userPreference.findUnique({ where: { userId } }), workspaces: out,
      feedback: await this.prisma.feedback.findMany({ where: { userId } }), stylistMessages: await this.prisma.stylistMessage.findMany({ where: { userId } }),
      searchHistory: await this.prisma.searchHistory.findMany({ where: { userId } }),
      notifications: await this.prisma.notification.findMany({ where: { userId } }) };
  }

  /** Deletes files and vectors first; if any step fails nothing in the database is removed, so retrying is safe. */
  async remove(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Password is incorrect.');
    const ids = (await this.prisma.workspace.findMany({ where: { ownerId: userId }, select: { id: true } })).map((w: any) => w.id);
    const images = await this.prisma.itemImage.findMany({ where: { item: { workspaceId: { in: ids } } } });
    const journals: any[] = await this.prisma.journalEntry.findMany({ where: { workspaceId: { in: ids } }, select: { photoKey: true } });
    let failed = 0;
    for (const k of [...images.flatMap((i: any) => [i.originalUrl, i.processedUrl, i.thumbnailUrl]), ...journals.map((j) => j.photoKey)].filter(Boolean)) await this.storage.remove(k).catch(() => failed++);
    try { for (const id of ids) await this.qdrant.deleteByWorkspace(id); } catch { failed++; }
    if (failed) throw new ServiceUnavailableException('Some stored data could not be deleted. Nothing was removed; please try again.');
    const inWs = { workspaceId: { in: ids } };
    await this.prisma.$transaction([
      this.prisma.searchHistory.deleteMany({ where: { OR: [inWs, { userId }] } }), this.prisma.feedback.deleteMany({ where: { OR: [inWs, { userId }] } }),
      this.prisma.stylistMessage.deleteMany({ where: { OR: [inWs, { userId }] } }), this.prisma.capsule.deleteMany({ where: inWs }),
      this.prisma.itemWearLog.deleteMany({ where: inWs }), this.prisma.laundryLog.deleteMany({ where: inWs }), this.prisma.notification.deleteMany({ where: { userId } }), this.prisma.journalEntry.deleteMany({ where: inWs }), this.prisma.shareFeedback.deleteMany({ where: inWs }), this.prisma.share.deleteMany({ where: inWs }), this.prisma.outfitEdge.deleteMany({ where: inWs }),
      this.prisma.auditLog.deleteMany({ where: { OR: [{ actorId: userId }, inWs] } }),
      this.prisma.user.delete({ where: { id: userId } }), // cascades workspaces, items, outfits, tokens, preferences
    ]);
    return { ok: true };
  }
}
