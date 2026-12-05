import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { IdeasService } from './ideas.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** "Generate new video" on the channel page (ADR 0017). */
@StaffOnly()
@Controller('channels/:id/next-video')
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  next(@Param('id', idParam) id: string) {
    return this.ideas.next(id);
  }

  /** One video now, from the next unused reference video. */
  @AdminOnly()
  @Post()
  @HttpCode(200)
  make(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string) {
    return this.ideas.make(actor.id, id);
  }
}
