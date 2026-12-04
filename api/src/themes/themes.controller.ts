import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { channelNameSchema, languageSchema } from '../channels/channels.domain.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { ThemesService } from './themes.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const nameBody = z.strictObject({ name: channelNameSchema.max(60) });
const suggestBody = z.strictObject({ language: languageSchema });
const treeQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(10_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) });

/** Themes and the tree of their channels (ADR 0025): staff read, admins write. */
@StaffOnly()
@Controller('themes')
export class ThemesController {
  constructor(private readonly themes: ThemesService) {}

  /** Every theme name (at most 100). */
  @Get()
  list() {
    return this.themes.list();
  }

  @Get('tree')
  tree(@Query(new ZodValidationPipe(treeQuery)) q: z.output<typeof treeQuery>) {
    return this.themes.tree(q.page, q.pageSize);
  }

  @AdminOnly()
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body(new ZodValidationPipe(nameBody)) body: z.output<typeof nameBody>) {
    return this.themes.create(actor.id, body.name);
  }

  @AdminOnly()
  @Patch(':id')
  rename(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(nameBody)) body: z.output<typeof nameBody>) {
    return this.themes.rename(id, body.name);
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', idParam) id: string): Promise<void> {
    await this.themes.remove(id);
  }

  /** Names the AI suggests for a new channel of this theme. */
  @AdminOnly()
  @Post(':id/channel-names')
  @HttpCode(200)
  suggest(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(suggestBody)) body: z.output<typeof suggestBody>) {
    return this.themes.suggestChannelNames(id, body.language);
  }
}
