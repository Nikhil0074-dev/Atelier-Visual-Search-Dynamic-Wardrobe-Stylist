import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WorkspaceGuard } from '../common/workspace.guard';
import { OCCASIONS } from '../compatibility/occasions';
import { JournalService } from './journal.service';

const ids = z.preprocess((v) => (Array.isArray(v) ? v : String(v ?? '').split(',').filter(Boolean)), z.array(z.string().uuid()).min(1).max(12));
const New = z.object({ itemIds: ids, outfitId: z.string().uuid().optional(), note: z.string().max(500).optional(), rating: z.coerce.number().int().min(1).max(5).optional(),
  occasion: z.enum(Object.keys(OCCASIONS) as [string, ...string[]]).optional(), date: z.coerce.date().refine((d) => d.getTime() < Date.now() + 864e5, 'Date cannot be in the future').optional() });
const Edit = New.pick({ note: true, rating: true, occasion: true }).strict();
// multipart forms send "" for blank fields
const clean = (b: Record<string, unknown> = {}) => Object.fromEntries(Object.entries(b).filter(([, v]) => v !== ''));
const ok = <T extends z.ZodTypeAny>(s: T, b: unknown): z.infer<T> => { const r = s.safeParse(clean(b as any)); if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)); return r.data; };

@UseGuards(JwtAuthGuard, WorkspaceGuard)
@Controller('journal')
export class JournalController {
  constructor(private j: JournalService) {}
  @Post() @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 10 * 1024 * 1024 } }))
  create(@Req() r: any, @UploadedFile() f: Express.Multer.File | undefined, @Body() b: unknown) { return this.j.create(r.workspaceId, r.user.userId, ok(New, b), f?.buffer); }
  @Get() list(@Req() r: any) { return this.j.list(r.workspaceId, r.user.userId); }
  @Patch(':id') update(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.j.update(r.workspaceId, r.user.userId, id, ok(Edit, b)); }
  @Delete(':id') remove(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.j.remove(r.workspaceId, r.user.userId, id); }
}
