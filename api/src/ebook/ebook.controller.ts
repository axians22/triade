import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { briefSchema, MAX_GIFTS } from './ebook.domain.js';
import { EbookService } from './ebook.service.js';

const idParam = new ZodValidationPipe(z.uuid());
/** Which book was read or is being deleted: the `startedAt` the panel showed. */
const bookQuery = z.strictObject({ startedAt: z.iso.datetime() });
const fileParam = new ZodValidationPipe(z.coerce.number().int().min(0).max(MAX_GIFTS));

/**
 * The e-book of a channel (ADR 0023). Staff see how it is going; admins start it, continue it, approve it, delete it
 * and download the files. There is no public route: the files are what is sold, and delivering them stays with whoever
 * takes the payment.
 */
@StaffOnly()
@Controller('channels/:id/ebook')
export class EbookController {
  constructor(private readonly ebooks: EbookService) {}

  @Get()
  view(@Param('id', idParam) id: string) {
    return this.ebooks.view(id);
  }

  @AdminOnly()
  @Post()
  @HttpCode(202)
  start(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string, @Body(new ZodValidationPipe(briefSchema)) body: z.output<typeof briefSchema>) {
    return this.ebooks.start(actor.id, id, body);
  }

  @AdminOnly()
  @Post('resume')
  @HttpCode(202)
  resume(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string) {
    return this.ebooks.resume(actor.id, id);
  }

  @AdminOnly()
  @Post('approve')
  @HttpCode(200)
  approve(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string, @Body(new ZodValidationPipe(bookQuery)) body: z.output<typeof bookQuery>) {
    return this.ebooks.approve(actor.id, id, new Date(body.startedAt));
  }

  @AdminOnly()
  @Delete()
  @HttpCode(204)
  async remove(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string, @Query(new ZodValidationPipe(bookQuery)) q: z.output<typeof bookQuery>): Promise<void> {
    await this.ebooks.remove(actor.id, id, new Date(q.startedAt));
  }

  /** The file name comes from the title of the book, never from the request. */
  @AdminOnly()
  @Get('files/:index')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async file(@Param('id', idParam) id: string, @Param('index', fileParam) index: number, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { name, bytes } = await this.ebooks.file(id, index);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': String(bytes.length) });
    return new StreamableFile(bytes);
  }
}
