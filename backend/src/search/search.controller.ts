import { BadRequestException, Body, Controller, HttpCode, Get, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { CATEGORIES } from '../items/item.schema';
import { SearchService } from './search.service';

const Body_ = z.object({
  query: z.string().max(200).optional(), category: z.enum(CATEGORIES).optional(),
  color: z.string().max(40).optional(), limit: z.coerce.number().int().min(1).max(50).optional(),
});
// Multipart forms send empty strings for blank fields; treat them as absent.
const parse = (b: Record<string, unknown> = {}) => {
  const r = Body_.safeParse(Object.fromEntries(Object.entries(b).filter(([, v]) => v !== '')));
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  return r.data;
};
const OPTS = { limits: { fileSize: 10 * 1024 * 1024 } };

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('search')
export class SearchController {
  constructor(private s: SearchService) {}

  @HttpCode(200) @Post('visual') @UseInterceptors(FileInterceptor('file', OPTS))
  visual(@Req() r: any, @UploadedFile() f: Express.Multer.File, @Body() b: any) {
    if (!f) throw new BadRequestException('Attach an image.');
    return this.s.run(r.workspaceId, r.user.userId, 'visual', f.buffer, { ...parse(b), query: undefined });
  }
  @HttpCode(200) @Post('text') text(@Req() r: any, @Body() b: any) { return this.s.run(r.workspaceId, r.user.userId, 'text', undefined, parse(b)); }

  @HttpCode(200) @Post('hybrid') @UseInterceptors(FileInterceptor('file', OPTS))
  hybrid(@Req() r: any, @UploadedFile() f: Express.Multer.File | undefined, @Body() b: any) {
    return this.s.run(r.workspaceId, r.user.userId, 'hybrid', f?.buffer, parse(b));
  }
  @HttpCode(200) @Post('duplicate-check') @UseInterceptors(FileInterceptor('file', OPTS))
  dup(@Req() r: any, @UploadedFile() f: Express.Multer.File, @Body() b: any) {
    if (!f) throw new BadRequestException('Attach an image.');
    return this.s.duplicateCheck(r.workspaceId, r.user.userId, f.buffer, parse(b).category);
  }
  @Get('history') history(@Req() r: any) { return this.s.history(r.workspaceId, r.user.userId); }
}
