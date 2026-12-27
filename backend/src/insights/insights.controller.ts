import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { InsightsService } from './insights.service';

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('insights')
export class InsightsController {
  constructor(private s: InsightsService) {}
  @Get('compatibility') compat(@Req() r: any) { return this.s.compatibility(r.workspaceId); }
  @Get('overview') overview(@Req() r: any) { return this.s.overview(r.workspaceId); }
  @Get('cost-per-wear') cpw(@Req() r: any) { return this.s.costPerWear(r.workspaceId); }
  @Get('unused-items') unused(@Req() r: any, @Query('days') d?: string) { return this.s.unused(r.workspaceId, Math.min(730, Math.max(7, +(d ?? 90) || 90))); }
  @Get('color-palette') colors(@Req() r: any) { return this.s.colors(r.workspaceId); }
  @Get('wardrobe-gaps') gaps(@Req() r: any) { return this.s.gaps(r.workspaceId); }
  @Get('style-evolution') style(@Req() r: any) { return this.s.styleEvolution(r.workspaceId); }
}
