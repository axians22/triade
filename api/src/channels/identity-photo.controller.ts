import { Body, Controller, Delete, Get, Param, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AdminOnly, StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { PHOTO_PROVIDERS } from '../photos/stock-photos.js';
import { ChannelsService } from './channels.service.js';
import { IdentityPhotoService, PHOTO_MAX_PAGE } from './identity-photo.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const query = z.string().trim().min(2).max(60);
const searchQuery = z.strictObject({ query, page: z.coerce.number().int().min(1).max(PHOTO_MAX_PAGE).default(1) });
const chooseBody = z.strictObject({ provider: z.enum(PHOTO_PROVIDERS), photoId: z.string().regex(/^\d{1,20}$/), query: query.or(z.literal('')).default('') });

/** The photo of a channel identity (ADR 0028): admins search, choose and remove; staff see it. */
@StaffOnly()
@Controller('channels/:id/identity')
export class IdentityPhotoController {
  constructor(
    private readonly photos: IdentityPhotoService,
    private readonly channels: ChannelsService,
  ) {}

  @AdminOnly()
  @Get('photos')
  search(@Param('id', idParam) id: string, @Query(new ZodValidationPipe(searchQuery)) q: z.output<typeof searchQuery>) {
    return this.photos.search(id, q.query, q.page);
  }

  @Get('photo')
  async file(@Param('id', idParam) id: string, @Res() res: Response): Promise<void> {
    const photo = await this.photos.file(id);
    res.set({ 'Content-Type': photo.mime, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' }).end(Buffer.from(photo.bytes));
  }

  @AdminOnly()
  @Put('photo')
  async choose(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(chooseBody)) body: z.output<typeof chooseBody>) {
    await this.photos.choose(id, body.provider, body.photoId, body.query);
    return this.channels.get(id);
  }

  @AdminOnly()
  @Delete('photo')
  async remove(@Param('id', idParam) id: string) {
    await this.photos.remove(id);
    return this.channels.get(id);
  }
}
