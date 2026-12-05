import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { languageSchema } from '../channels/channels.domain.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { nicheNameSchema, PROMPT_MAX, northSchema, type NorthInput, slugSchema } from './niches.domain.js';
import { ChannelLinesService } from './channel-lines.service.js';
import { NichesService } from './niches.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const versionParam = new ZodValidationPipe(z.coerce.number().int().min(1).max(1_000_000));
const createBody = z.strictObject({ name: nicheNameSchema, slug: slugSchema.optional(), north: northSchema.optional() });
const patchBody = z
  .strictObject({ name: nicheNameSchema.optional(), slug: slugSchema.optional() })
  .refine((b) => b.name !== undefined || b.slug !== undefined, 'give a name or a slug');
const linesQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(10_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) });
const pageQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
const draftBody = z.strictObject({ language: languageSchema, prompt: z.string().trim().min(1).max(PROMPT_MAX) });

/** Niches and their north: staff read, admins write (docs/08-aplicacao.md section 3). */
@StaffOnly()
@Controller('niches')
export class NichesController {
  constructor(
    private readonly niches: NichesService,
    private readonly lines: ChannelLinesService,
  ) {}

  @Get()
  list() {
    return this.niches.list();
  }

  /** The channels of the first screen, with where each one publishes. */
  @Get('lines')
  channelLines(@Query(new ZodValidationPipe(linesQuery)) q: z.output<typeof linesQuery>) {
    return this.lines.page(q.page, q.pageSize);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string) {
    return this.niches.get(id);
  }

  /** The niche's reference (outlier) videos, best ratio first, a page at a time. */
  @Get(':id/reference-videos')
  referenceVideos(@Param('id', idParam) id: string, @Query(new ZodValidationPipe(pageQuery)) q: z.output<typeof pageQuery>) {
    return this.niches.referenceVideos(id, q.page, q.pageSize);
  }

  /** Every north version, newest first. */
  @Get(':id/norths')
  versions(@Param('id', idParam) id: string) {
    return this.niches.versions(id);
  }

  @Get(':id/norths/:version')
  version(@Param('id', idParam) id: string, @Param('version', versionParam) version: number) {
    return this.niches.version(id, version);
  }

  @AdminOnly()
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body(new ZodValidationPipe(createBody)) body: z.output<typeof createBody>) {
    return this.niches.create(actor.id, body);
  }

  @AdminOnly()
  @Patch(':id')
  rename(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(patchBody)) body: z.output<typeof patchBody>) {
    return this.niches.rename(id, body);
  }

  /** Saves the north as a new version (the previous ones are kept). */
  @AdminOnly()
  @Put(':id/north')
  saveNorth(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string, @Body(new ZodValidationPipe(northSchema)) north: NorthInput) {
    return this.niches.saveNorth(actor.id, id, north);
  }

  /** The AI writes the content (north) from the admin's description; nothing is saved. */
  @AdminOnly()
  @Post(':id/content-draft')
  @HttpCode(200)
  contentDraft(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(draftBody)) body: z.output<typeof draftBody>) {
    return this.niches.contentDraft(id, body.language, body.prompt);
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', idParam) id: string): Promise<void> {
    await this.niches.remove(id);
  }
}
