import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.module';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const REFRESH_DAYS = 30;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } }))
      throw new ConflictException('An account with this email already exists.');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { email, passwordHash, name: dto.name } });
      const ws = await tx.workspace.create({ data: { ownerId: u.id, name: `${dto.name}'s wardrobe` } });
      await tx.workspaceMember.create({ data: { workspaceId: ws.id, userId: u.id, role: 'owner' } });
      await tx.userPreference.create({ data: { userId: u.id } });
      await tx.auditLog.create({ data: { actorId: u.id, workspaceId: ws.id, action: 'register', resourceType: 'user', resourceId: u.id } });
      return u;
    });
    return this.issue(user.id, user.email);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    const ok = user && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!user || !ok || user.status !== 'active') throw new UnauthorizedException('Email or password is incorrect.');
    await this.prisma.auditLog.create({ data: { actorId: user.id, action: 'login', resourceType: 'user', resourceId: user.id } });
    return this.issue(user.id, user.email);
  }

  // Refresh-token rotation: each token is single use.
  async refresh(token: string) {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha(token) } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) throw new UnauthorizedException('Session expired. Sign in again.');
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: row.userId } });
    return this.issue(user.id, user.email);
  }

  async logout(token: string) {
    await this.prisma.refreshToken.updateMany({ where: { tokenHash: sha(token), revokedAt: null }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, name: true, memberships: { select: { role: true, workspace: { select: { id: true, name: true } } } } },
    });
    return { id: u.id, email: u.email, name: u.name, workspaces: u.memberships.map((m) => ({ ...m.workspace, role: m.role })) };
  }

  private async issue(userId: string, email: string) {
    const accessToken = await this.jwt.signAsync({ sub: userId, email }, { expiresIn: '15m' });
    const refreshToken = randomBytes(48).toString('hex');
    await this.prisma.refreshToken.create({
      data: { userId, tokenHash: sha(refreshToken), expiresAt: new Date(Date.now() + REFRESH_DAYS * 864e5) },
    });
    return { accessToken, refreshToken };
  }
}
