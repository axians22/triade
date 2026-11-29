import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { type AuthenticatedRequest, type AuthUser, toAuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { hashToken } from '../auth/session.service.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AttemptLimiter } from '../common/rate-limit/attempt-limiter.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { SetupService } from './setup.service.js';

export const CLAIM_ATTEMPTS_PER_MINUTE = 5;

const claimSchema = z.strictObject({ code: z.string().trim().min(1).max(64) });

@Controller('setup')
export class SetupController {
  /** 5 attempts a minute per session and per IP, right or wrong. */
  readonly limiter = new AttemptLimiter(CLAIM_ATTEMPTS_PER_MINUTE, 60_000);

  constructor(private readonly setup: SetupService) {}

  /** Whether the panel should offer the setup code screen (no admin yet). */
  @Public()
  @Get('status')
  async status() {
    return { setupRequired: !(await this.setup.adminExists()) };
  }

  @Post('claim')
  @HttpCode(200)
  async claim(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(claimSchema)) body: z.output<typeof claimSchema>,
  ) {
    const keys = [`session:${hashToken(req.sessionToken ?? user.id)}`, `ip:${req.ip ?? 'unknown'}`];
    if (!this.limiter.hit(keys)) {
      throw new AppException(ErrorCode.RATE_LIMITED, 'Too many attempts. Wait a minute and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return { user: toAuthUser(await this.setup.claim(user.id, body.code)) };
  }
}
