import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { AVAILABILITY, CARE_METHODS } from './care';
import { LaundryService } from './laundry.service';

const Ids = z.array(z.string().uuid()).min(1).max(100);
const Avail = z.object({ itemIds: Ids, availability: z.enum(AVAILABILITY) });
const Log = z.object({ itemIds: Ids, kind: z.enum(['wash', 'dry_clean', 'repair']).default('wash'), method: z.enum(CARE_METHODS).optional(), notes: z.string().max(200).optional() });
const Care = z.object({ careMethod: z.enum(CARE_METHODS).nullable().optional(), washAfterWears: z.number().int().min(0).max(100).nullable().optional() }).strict();
const ok = <T extends z.ZodTypeAny>(s: T, b: unknown): z.infer<T> => {
  const r = s.safeParse(b); if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)); return r.data;
};

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('laundry')
export class LaundryController {
  constructor(private l: LaundryService) {}
  @Get() overview(@Req() r: any) { return this.l.overview(r.workspaceId); }
  @Get('history') history(@Req() r: any, @Query('itemId') itemId?: string) { return this.l.history(r.workspaceId, itemId && z.string().uuid().safeParse(itemId).success ? itemId : undefined); }
  @Post('availability') availability(@Req() r: any, @Body() b: unknown) { const d = ok(Avail, b); return this.l.setAvailability(r.workspaceId, r.user.userId, d.itemIds, d.availability); }
  @Post('log') log(@Req() r: any, @Body() b: unknown) { return this.l.log(r.workspaceId, r.user.userId, ok(Log, b)); }
  @Put(':itemId') care(@Req() r: any, @Param('itemId', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.l.setCare(r.workspaceId, id, ok(Care, b)); }
}
