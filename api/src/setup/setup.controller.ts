import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { type AuthenticatedRequest, type AuthUser, toAuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { hashToken } from '../auth/session.service.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AttemptLimiter } from '../common/rate-limit/attempt-limiter.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { GoogleClientService, googleClientInput } from '../google/google-client.service.js';
import { AppConfig } from '../config/app-config.service.js';
import { SetupService } from './setup.service.js';

export const CLAIM_ATTEMPTS_PER_MINUTE = 5;

const codeField = z.string().trim().min(1).max(64);
const claimSchema = z.strictObject({ code: codeField });
const googleSchema = z.strictObject({ code: codeField, ...googleClientInput });

@Controller('setup')
export class SetupController {
  /** 5 attempts a minute per session and per IP, right or wrong. */
  readonly limiter = new AttemptLimiter(CLAIM_ATTEMPTS_PER_MINUTE, 60_000);

  constructor(
    private readonly setup: SetupService,
    private readonly googleClient: GoogleClientService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Whether the panel should offer the setup screens (no admin yet), whether the Google client is set and, while
   * setup is open, what to register in Google Cloud (public values: the panel origins and the OAuth redirect URI).
   */
  @Public()
  @Get('status')
  async status() {
    const setupRequired = !this.config.localMode && !(await this.setup.adminExists());
    const googleConfigured = (await this.googleClient.clientId()) !== null;
    if (!setupRequired) return { setupRequired, googleConfigured };
    const { javascriptOrigins, redirectUri } = await this.googleClient.status();
    return { setupRequired, googleConfigured, javascriptOrigins, redirectUri };
  }

  /**
   * Bootstrap (ADR 0014): with no admin yet, whoever holds the setup code saves the Google OAuth client, so that
   * Google sign-in (and then the claim) can work. The code is checked but NOT used up. Same limit as the claim.
   */
  @Public()
  @Post('google')
  @HttpCode(200)
  async google(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(googleSchema)) body: z.output<typeof googleSchema>) {
    if (!this.limiter.hit([`ip:${req.ip ?? 'unknown'}`])) throw rateLimited();
    await this.setup.checkCode(body.code);
    const status = await this.googleClient.set({ clientId: body.clientId, clientSecret: body.clientSecret });
    return { configured: status.configured, clientId: status.clientId, secretMasked: status.secretMasked };
  }

  @Post('claim')
  @HttpCode(200)
  async claim(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(claimSchema)) body: z.output<typeof claimSchema>,
  ) {
    const keys = [`session:${hashToken(req.sessionToken ?? user.id)}`, `ip:${req.ip ?? 'unknown'}`];
    if (!this.limiter.hit(keys)) throw rateLimited();
    return { user: toAuthUser(await this.setup.claim(user.id, body.code)) };
  }
}

function rateLimited(): AppException {
  return new AppException(ErrorCode.RATE_LIMITED, 'Too many attempts. Wait a minute and try again.', HttpStatus.TOO_MANY_REQUESTS);
}
