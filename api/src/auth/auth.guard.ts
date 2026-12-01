import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AppConfig } from '../config/app-config.service.js';
import { UsersService } from '../users/users.service.js';
import { type AuthenticatedRequest, toAuthUser } from './auth.types.js';
import { parseCookies, sessionCookieName } from './cookies.js';
import { ADMIN_ONLY, IS_PUBLIC, STAFF_ONLY } from './decorators.js';
import { LocalUserService } from './local-user.service.js';
import { SessionService } from './session.service.js';
import { setSessionCookie } from './session-cookie.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Global guard, closed by default (ADR 0006):
 * - state-changing methods must come from an origin in APP_ORIGINS (CSRF), public routes included;
 * - every route needs a valid session unless marked @Public();
 * - @AdminOnly() routes need an admin and @StaffOnly() an admin or a moderator, re-read from the database on
 *   every request, so a role change counts on the next request;
 * - in local mode (LOCAL_MODE, ADR 0014) no session is needed: every request is the built-in local admin, public
 *   routes included. The Origin check above still applies.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfig,
    private readonly sessions: SessionService,
    private readonly users: UsersService,
    private readonly localUser: LocalUserService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();

    if (UNSAFE_METHODS.has(req.method) && !this.originAllowed(req.headers.origin)) {
      throw AppException.forbidden(ErrorCode.ORIGIN_NOT_ALLOWED, 'Origin not allowed');
    }

    if (this.config.localMode) {
      // An admin: every role decorator passes.
      req.user = toAuthUser(await this.localUser.get());
      return true;
    }

    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const token = parseCookies(req.headers.cookie)[sessionCookieName(this.config.cookieSecure)];
    const session = token ? await this.sessions.validate(token) : null;
    const user = session ? await this.users.findById(session.userId) : null;
    if (!token || !session || !user) throw AppException.unauthenticated();
    req.sessionToken = token;
    if (session.renewedUntil) setSessionCookie(res, this.config.cookieSecure, token, session.renewedUntil);

    const authUser = toAuthUser(user);
    req.user = authUser;
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, targets) && !authUser.isAdmin) {
      throw AppException.forbidden(ErrorCode.FORBIDDEN, 'Admin only');
    }
    if (this.reflector.getAllAndOverride<boolean>(STAFF_ONLY, targets) && !authUser.isStaff) {
      throw AppException.forbidden(ErrorCode.FORBIDDEN, 'Admins and moderators only');
    }
    return true;
  }

  private originAllowed(origin: string | undefined): boolean {
    return origin !== undefined && this.config.appOrigins.includes(origin);
  }
}
