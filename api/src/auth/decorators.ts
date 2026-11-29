import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthenticatedRequest, AuthUser } from './auth.types.js';

export const IS_PUBLIC = 'triade:isPublic';
export const ADMIN_ONLY = 'triade:adminOnly';
export const STAFF_ONLY = 'triade:staffOnly';

/** Route (or controller) reachable without a session. Use sparingly. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route (or controller) restricted to admins, re-checked on every request. */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);

/** Route (or controller) for admins and moderators, re-checked on every request. */
export const StaffOnly = () => SetMetadata(STAFF_ONLY, true);

/** The user set by the AuthGuard. Only valid on non-public routes. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.user) throw new Error('CurrentUser used on a route without an authenticated user');
  return req.user;
});
