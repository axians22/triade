import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { languageSchema } from '../channels/channels.domain.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { CHANNEL_NAME_MAX } from './channel-names.js';
import { nicheNameSchema, PROMPT_MAX, northSchema, type NorthInput, slugSchema } from './niches.domain.js';
import { NichesService } from './niches.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const versionParam = new ZodValidationPipe(z.coerce.number().int().min(1).max(1_000_000));
const createBody = z.strictObject({ name: nicheNameSchema, slug: slugSchema.optional(), north: northSchema.optional(), themeId: z.uuid().nullable().optional() });
const patchBody = z
  .strictObject({ name: nicheNameSchema.optional(), slug: slugSchema.optional(), themeId: z.uuid().nullable().optional() })
  .refine((b) => b.name !== undefined || b.slug !== undefined || b.themeId !== undefined, 'give a name, a slug or a themeId');
const pageQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
const channelNamesBody = z.strictObject({ language: languageSchema });
const draftBody = z.strictObject({ language: languageSchema, prompt: z.string().trim().min(1).max(PROMPT_MAX) });
const channelNameChoiceBody = z.strictObject({ language: languageSchema, name: z.string().min(1).max(CHANNEL_NAME_MAX).nullable() });

/** Niches and their north: staff read, admins write (docs/08-aplicacao.md section 3). */
@StaffOnly()
@Controller('niches')
export class NichesController {
  constructor(private readonly niches: NichesService) {}

  @Get()
  list() {
    return this.niches.list();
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

  /** Asks the AI for channel names in one language and keeps them on the niche (ADR 0016). */
  @AdminOnly()
  @Post(':id/channel-names')
  @HttpCode(200)
  suggestChannelNames(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string, @Body(new ZodValidationPipe(channelNamesBody)) body: z.output<typeof channelNamesBody>) {
    return this.niches.suggestChannelNames(actor.id, id, body.language);
  }

  /** Picks which of the ideas of a language names its channel. */
  @AdminOnly()
  @Put(':id/channel-names/choice')
  chooseChannelName(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(channelNameChoiceBody)) body: z.output<typeof channelNameChoiceBody>) {
    return this.niches.chooseChannelName(id, body.language, body.name);
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', idParam) id: string): Promise<void> {
    await this.niches.remove(id);
  }
}
