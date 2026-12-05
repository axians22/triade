import { pipeline } from 'node:stream/promises';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { byteRange } from './byte-range.js';
import { VideosService } from './videos.service.js';

const idParam = new ZodValidationPipe(z.uuid());
/** Plan section 4: theme up to 200 characters, "how it should be" up to 1,000. */
const createBody = z.strictObject({
  channelId: z.uuid(),
  theme: z.string().trim().min(1).max(200),
  howItShouldBe: z.string().trim().max(1000).default(''),
});
const pageQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  channelId: z.uuid().optional(),
});

/** The video queue: staff ask for videos, follow them, retry and cancel (docs/08-aplicacao.md section 3). */
@StaffOnly()
@Controller('videos')
export class VideosController {
  constructor(private readonly videos: VideosService) {}

  @Post()
  create(@CurrentUser() actor: AuthUser, @Body(new ZodValidationPipe(createBody)) body: z.output<typeof createBody>) {
    return this.videos.create(actor.id, body);
  }

  /** Newest first. */
  @Get()
  list(@Query(new ZodValidationPipe(pageQuery)) q: z.output<typeof pageQuery>) {
    return this.videos.list(q.page, q.pageSize, q.channelId);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string) {
    return this.videos.get(id);
  }

  /** The rendered MP4, for staff to watch in the panel; byte ranges let the player seek. */
  @Get(':id/file')
  async file(@Param('id', idParam) id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const { handle, bytes } = await this.videos.openFile(id);
    const range = byteRange(req.headers.range, bytes);
    res.set({ 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    if (range === 'unsatisfiable') {
      await handle.close();
      res.status(416).set('Content-Range', `bytes */${bytes}`).end();
      return;
    }
    const { start, end } = range ?? { start: 0, end: bytes - 1 };
    if (range) res.status(206).set('Content-Range', `bytes ${start}-${end}/${bytes}`);
    res.set({ 'Content-Type': 'video/mp4', 'Content-Disposition': `inline; filename="video-${id}.mp4"`, 'Content-Length': String(end - start + 1) });
    if (req.method === 'HEAD') {
      await handle.close();
      res.end();
      return;
    }
    // The stream owns the handle: destroying it closes the file.
    const file = handle.createReadStream({ start, end });
    try {
      await pipeline(file, res);
    } catch {
      // The player gives up on requests on every seek. If it left before the pipeline began, pipeline refuses without touching the file.
      file.destroy();
      res.destroy();
    }
  }

  @Post(':id/retry')
  @HttpCode(200)
  retry(@Param('id', idParam) id: string) {
    return this.videos.retry(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', idParam) id: string) {
    return this.videos.cancel(id);
  }

  /** Deletes the video here; the copy on YouTube stays. */
  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string): Promise<void> {
    await this.videos.remove(actor.id, id);
  }
}
