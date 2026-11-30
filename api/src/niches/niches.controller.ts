import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { nicheNameSchema, northSchema, type NorthInput, slugSchema } from './niches.domain.js';
import { NichesService } from './niches.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const versionParam = new ZodValidationPipe(z.coerce.number().int().min(1).max(1_000_000));
const createBody = z.strictObject({ name: nicheNameSchema, slug: slugSchema.optional(), north: northSchema.optional() });
const patchBody = z
  .strictObject({ name: nicheNameSchema.optional(), slug: slugSchema.optional() })
  .refine((b) => b.name !== undefined || b.slug !== undefined, 'give a name or a slug');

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

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', idParam) id: string): Promise<void> {
    await this.niches.remove(id);
  }
}
