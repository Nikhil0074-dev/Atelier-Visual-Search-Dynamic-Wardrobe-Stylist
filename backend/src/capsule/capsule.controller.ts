import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { OCCASIONS } from '../compatibility/occasions';
import { CapsuleService } from './capsule.service';

const Gen = z.object({ destination: z.string().max(80).optional(), days: z.number().int().min(1).max(21), minC: z.number().min(-40).max(50), maxC: z.number().min(-40).max(55),
  rain: z.boolean().default(false), occasions: z.array(z.enum(Object.keys(OCCASIONS) as [string, ...string[]])).max(8).default([]), luggage: z.enum(['carry-on', 'checked']).default('carry-on') })
  .refine((v) => v.maxC >= v.minC, { message: 'maxC must be at least minC' });

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('capsule')
export class CapsuleController {
  constructor(private c: CapsuleService) {}
  @Post('generate') gen(@Req() r: any, @Body() b: unknown) {
    const p = Gen.safeParse(b); if (!p.success) throw new BadRequestException(p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
    return this.c.generate(r.workspaceId, p.data);
  }
  @Get() list(@Req() r: any) { return this.c.list(r.workspaceId); }
  @Get(':id') get(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.c.get(r.workspaceId, id); }
  @Delete(':id') del(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.c.remove(r.workspaceId, id); }
}
