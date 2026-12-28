import { BadRequestException, Body, Controller, HttpCode, Delete, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { StylistService } from './stylist.service';

const Wx = z.object({ tempC: z.number(), feelsLikeC: z.number(), humidity: z.number().default(50), rainProb: z.number().min(0).max(1).default(0), windMs: z.number().default(0), uv: z.number().default(0), condition: z.string().default('') });
const Chat = z.object({ message: z.string().trim().min(1).max(500), weather: Wx.optional() });

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('stylist')
export class StylistController {
  constructor(private s: StylistService) {}
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post('chat')
  chat(@Req() r: any, @Body() b: unknown) {
    const p = Chat.safeParse(b); if (!p.success) throw new BadRequestException('Send a message of up to 500 characters.');
    return this.s.chat(r.workspaceId, r.user.userId, p.data.message, p.data.weather);
  }
  @Get('history') history(@Req() r: any) { return this.s.history(r.workspaceId, r.user.userId); }
  @Delete('history') clear(@Req() r: any) { return this.s.clear(r.workspaceId, r.user.userId); }
}
