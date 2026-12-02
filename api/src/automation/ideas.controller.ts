import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser, StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { IdeasService } from './ideas.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** Automatic themes (ADR 0017): what the scheduler will do, and the suggestions staff accept or dismiss. */
@StaffOnly()
@Controller('automation')
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  view() {
    return this.ideas.view();
  }

  /** One pass now instead of waiting for the next 10 minutes; the weekly pace still applies. */
  @AdminOnly()
  @Post('run')
  @HttpCode(200)
  async run() {
    await this.ideas.tick();
    return this.ideas.view();
  }

  /** "Generate new video" on the channel page: one video now, from the next unused outlier. */
  @AdminOnly()
  @Post('channels/:id/make')
  @HttpCode(200)
  make(@Param('id', idParam) id: string) {
    return this.ideas.makeNow(id);
  }

  @Post('ideas/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string) {
    return this.ideas.accept(actor.id, id);
  }

  @Post('ideas/:id/dismiss')
  @HttpCode(200)
  dismiss(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string) {
    return this.ideas.dismiss(actor.id, id);
  }
}
