import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { AppConfig } from '../config/app-config.service.js';
import { GoogleClientService } from '../google/google-client.service.js';
import { UsersService } from '../users/users.service.js';
import { type AuthenticatedRequest, type AuthUser, toAuthUser } from './auth.types.js';
import { parseCookies, sessionCookieName } from './cookies.js';
import { CurrentUser, Public } from './decorators.js';
import { GoogleTokenVerifier } from './google-verifier.js';
import { SessionService } from './session.service.js';
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

const googleLoginSchema = z.strictObject({ credential: z.string().min(10).max(8192) });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly config: AppConfig,
    private readonly verifier: GoogleTokenVerifier,
    private readonly users: UsersService,
    private readonly sessions: SessionService,
    private readonly googleClient: GoogleClientService,
  ) {}

  /** Tells the panel whether Google Sign-In is configured (and its client id), and whether it runs in local mode. */
  @Public()
  @Get('config')
  async authConfig() {
    const clientId = await this.googleClient.clientId();
    return { googleConfigured: clientId !== null, googleClientId: clientId, localMode: this.config.localMode };
  }

  /**
   * Any verified Google account may sign in; it starts as "user" (waiting for access) until an admin promotes it.
   * An e-mail listed in ADMIN_EMAILS is made admin on every sign-in (ADR 0014).
   */
  @Public()
  @Post('google')
  @HttpCode(200)
  async google(
    @Body(new ZodValidationPipe(googleLoginSchema)) body: z.output<typeof googleLoginSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const identity = await this.verifier.verify(body.credential);
    const listedAdmin = this.config.adminEmails.includes(identity.email);
    const user = await this.users.upsertOnLogin(identity.email, identity.name, identity.avatarUrl ?? null, listedAdmin);
    const { token, expiresAt } = await this.sessions.create(user.id);
    setSessionCookie(res, this.config.cookieSecure, token, expiresAt);
    return { user: toAuthUser(user) };
  }

  /** Public so an expired session can still clear its cookie; the Origin check still applies. A no-op in local mode. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    if (this.config.localMode) return;
    const token = parseCookies(req.headers.cookie)[sessionCookieName(this.config.cookieSecure)];
    if (token) await this.sessions.revoke(token);
    clearSessionCookie(res, this.config.cookieSecure);
  }

  /** The signed-in user and their role (the panel shows "waiting for access" to a plain user). */
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return { user };
  }
}
