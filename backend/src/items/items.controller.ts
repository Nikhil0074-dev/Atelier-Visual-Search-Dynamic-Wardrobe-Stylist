import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { ItemsService } from './items.service';
import { CropSchema, UpdateSchema } from './item.schema';

const LIMIT = { fileSize: 10 * 1024 * 1024 };

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('items')
export class ItemsController {
  constructor(private items: ItemsService) {}

  @Post('upload') @UseInterceptors(FileInterceptor('file', { limits: LIMIT }))
  upload(@Req() r: any, @UploadedFile() f: Express.Multer.File) { this.items.assertBatch([f].filter(Boolean)); return this.items.ingest(r.workspaceId, r.user.userId, f); }

  @Post('batch-upload') @UseInterceptors(FilesInterceptor('files', 50, { limits: LIMIT }))
  async batch(@Req() r: any, @UploadedFiles() files: Express.Multer.File[]) {
    this.items.assertBatch(files);
    const results = [];
    for (const f of files) results.push(await this.items.ingest(r.workspaceId, r.user.userId, f));
    return { results };
  }

  @Get() list(@Req() r: any, @Query('page') page?: string, @Query('limit') limit?: string, @Query('category') category?: string, @Query('color') color?: string, @Query('q') q?: string) {
    return this.items.list(r.workspaceId, Math.max(1, +(page ?? 1) || 1), Math.min(100, +(limit ?? 40) || 40), { category, color, q });
  }
  @Get(':id') get(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.items.get(r.workspaceId, id); }

  @Patch(':id') update(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const parsed = UpdateSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
    return this.items.update(r.workspaceId, r.user.userId, id, parsed.data);
  }
  @Post(':id/recrop') @HttpCode(202) recrop(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const p = CropSchema.safeParse(body); if (!p.success) throw new BadRequestException(p.error.issues.map((i) => i.message));
    return this.items.recrop(r.workspaceId, r.user.userId, id, p.data);
  }
  @Post(':id/split') @HttpCode(202) split(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.items.split(r.workspaceId, r.user.userId, id); }
  @Delete(':id') remove(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.items.remove(r.workspaceId, r.user.userId, id); }
}
