import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { OCCASIONS } from '../compatibility/occasions';
import { HistoryService } from './history.service';

const Log = z.object({ date: z.coerce.date().refine((d) => d.getTime() < Date.now() + 864e5, 'Date cannot be in the future').optional(),
  occasion: z.enum(Object.keys(OCCASIONS) as [string, ...string[]]).optional(), feedback: z.number().int().min(1).max(5).optional() });
const Fb = z.object({ itemIds: z.array(z.string().uuid()).min(1).max(8), outfitType: z.enum(['safe', 'bold', 'weather', 'manual']).optional(), occasion: z.string().max(20).optional(),
  kind: z.enum(['selected', 'rejected', 'rating']), rating: z.number().int().min(1).max(5).optional(), reason: z.string().max(200).optional() });
const ok = <T extends z.ZodTypeAny>(s: T, b: unknown): z.infer<T> => {
  const r = s.safeParse(b ?? {}); if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)); return r.data;
};

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller()
export class HistoryController {
  constructor(private h: HistoryService) {}
  @Post('outfits/:id/log') log(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.h.log(r.workspaceId, r.user.userId, id, ok(Log, b)); }
  @Get('wear') list(@Req() r: any) { return this.h.list(r.workspaceId); }
  @Delete('wear/:id') undo(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.h.undo(r.workspaceId, id); }
  @Post('feedback') feedback(@Req() r: any, @Body() b: unknown) { return this.h.feedback(r.workspaceId, r.user.userId, ok(Fb, b)); }
}
