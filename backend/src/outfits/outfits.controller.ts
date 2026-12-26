import { BadRequestException, Body, Controller, HttpCode, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { OCCASIONS } from '../compatibility/occasions';
import { OutfitsService } from './outfits.service';

const occ = z.enum(Object.keys(OCCASIONS) as [string, ...string[]]);
// Weather is an input (from the weather API or typed by hand). Scores derived from it are always computed on the server.
const Wx = z.object({
  tempC: z.number().min(-60).max(60), feelsLikeC: z.number().min(-70).max(70).optional(), humidity: z.number().min(0).max(100).default(50),
  rainProb: z.number().min(0).max(1).default(0), windMs: z.number().min(0).max(80).default(0), uv: z.number().min(0).max(15).default(0), condition: z.string().max(40).default(''),
}).transform((w) => ({ ...w, feelsLikeC: w.feelsLikeC ?? w.tempC }));
const Gen = z.object({ occasion: occ.default('casual'), recommendationCount: z.number().int().min(1).max(3).default(1), weather: Wx.optional() });
const Score = z.object({ itemIds: z.array(z.string().uuid()).min(1).max(8), occasion: occ.optional(), weather: Wx.optional() });
const Save = z.object({ itemIds: z.array(z.string().uuid()).min(2).max(8), type: z.enum(['safe', 'bold', 'weather', 'manual']), occasion: occ.optional(), name: z.string().max(80).optional(), weather: Wx.optional() });
const ok = <T extends z.ZodTypeAny>(s: T, b: unknown): z.infer<T> => {
  const r = s.safeParse(b); if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)); return r.data;
};

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('outfits')
export class OutfitsController {
  constructor(private o: OutfitsService) {}
  @HttpCode(200) @Post('generate') generate(@Req() r: any, @Body() b: unknown) { const d = ok(Gen, b); return this.o.generate(r.workspaceId, r.user.userId, { occasion: d.occasion, perType: d.recommendationCount, weather: d.weather }); }
  @HttpCode(200) @Post('score') score(@Req() r: any, @Body() b: unknown) { const d = ok(Score, b); return this.o.score(r.workspaceId, d.itemIds, d.occasion, d.weather); }
  @Post() save(@Req() r: any, @Body() b: unknown) { return this.o.save(r.workspaceId, r.user.userId, ok(Save, b)); }
  @Get() list(@Req() r: any) { return this.o.list(r.workspaceId); }
  @Get(':id') get(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.o.get(r.workspaceId, id); }
  @Post(':id/favorite') fav(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.o.favorite(r.workspaceId, id); }
  @Delete(':id') del(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.o.remove(r.workspaceId, id); }
}
