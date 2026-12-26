import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';

/** Resolves the caller's workspace and rejects anyone who is not a member. Run after JwtAuthGuard. */
@Injectable()
export class WorkspaceGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const requested = req.headers['x-workspace-id'] as string | undefined;
    const m = await this.prisma.workspaceMember.findFirst({
      where: { userId: req.user.userId, ...(requested ? { workspaceId: requested } : {}) },
      orderBy: { workspace: { createdAt: 'asc' } },
    });
    if (!m) throw new ForbiddenException('You do not have access to this wardrobe.');
    req.workspaceId = m.workspaceId;
    req.workspaceRole = m.role;
    return true;
  }
}
