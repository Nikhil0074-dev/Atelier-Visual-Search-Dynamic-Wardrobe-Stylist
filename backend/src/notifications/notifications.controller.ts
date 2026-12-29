import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { NotificationsService } from './notifications.service';

const Prefs = z.object({ enabled: z.boolean(), wash_due: z.boolean(), unused: z.boolean() }).partial().strict();

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private n: NotificationsService) {}
  @Get() list(@Req() r: any) { return this.n.list(r.workspaceId, r.user.userId); }
  @Get('unread-count') count(@Req() r: any) { return this.n.unread(r.workspaceId, r.user.userId); }
  @Put('preferences') prefs(@Req() r: any, @Body() b: unknown) {
    const p = Prefs.safeParse(b); if (!p.success) throw new BadRequestException('Invalid notification settings.');
    return this.n.setPrefs(r.user.userId, p.data);
  }
  @Post('read-all') readAll(@Req() r: any) { return this.n.readAll(r.user.userId); }
  @Post(':id/read') read(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.n.read(r.user.userId, id); }
}
