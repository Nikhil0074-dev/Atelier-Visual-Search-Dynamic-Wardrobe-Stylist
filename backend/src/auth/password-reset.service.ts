import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.module';
import { MailerService } from './mailer.service';
import { RESET_COOLDOWN_SEC, RESET_TTL_MIN, hashToken, isUsable, newResetToken } from './reset';

@Injectable()
export class PasswordResetService {
  private log = new Logger('password-reset');
  constructor(private prisma: PrismaService, private mailer: MailerService) {}

  /** Always resolves the same way, so the endpoint cannot be used to discover which emails have accounts. */
  async request(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || user.status !== 'active') return;
    // Cooldown: one email per minute per account, so the form cannot be used to flood someone's inbox.
    const recent = await this.prisma.passwordReset.findFirst({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - RESET_COOLDOWN_SEC * 1000) } } });
    if (recent) return;
    await this.prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } }); // only the newest link works
    const { token, hash } = newResetToken();
    await this.prisma.passwordReset.create({ data: { userId: user.id, tokenHash: hash, expiresAt: new Date(Date.now() + RESET_TTL_MIN * 60_000) } });
    const link = `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/reset-password?token=${token}`;
    // Not awaited: response time should not reveal whether an email was sent.
    void this.mailer.send(user.email, 'Reset your Atelier password',
      `Someone asked to reset the password for your Atelier account.\n\nOpen this link within ${RESET_TTL_MIN} minutes to choose a new password:\n${link}\n\nIf this was not you, ignore this email: your password has not changed.`)
      .catch((e) => this.log.warn(`reset email failed: ${e.message}`));
  }

  async reset(token: string, password: string): Promise<void> {
    const bad = () => new BadRequestException('This reset link is invalid or has expired. Request a new one.');
    const row = await this.prisma.passwordReset.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!row || !isUsable(row)) throw bad();
    const passwordHash = await bcrypt.hash(password, 12);
    await this.prisma.$transaction(async (tx: any) => {
      // Atomic single use: only one concurrent request can flip usedAt from null.
      const claimed = await tx.passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
      if (claimed.count !== 1) throw bad();
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      await tx.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }); // sign out everywhere
      await tx.auditLog.create({ data: { actorId: row.userId, action: 'password.reset', resourceType: 'user', resourceId: row.userId } });
    });
  }
}
