import { BadRequestException, Body, Controller, Delete, Get, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { PersonalizationService } from './personalization.service';

const Settings = z.object({ personalization: z.boolean().optional(), repeatWindowDays: z.number().int().min(0).max(30).optional() }).strict();

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('personalization')
export class PersonalizationController {
  constructor(private p: PersonalizationService) {}
  @Get() get(@Req() r: any) { return this.p.summary(r.workspaceId, r.user.userId); }
  @Put('settings') put(@Req() r: any, @Body() b: unknown) {
    const s = Settings.safeParse(b); if (!s.success) throw new BadRequestException('Repeat window must be 0 to 30 days.');
    return this.p.update(r.user.userId, s.data);
  }
  @Delete('data') reset(@Req() r: any) { return this.p.reset(r.workspaceId, r.user.userId); }
}
