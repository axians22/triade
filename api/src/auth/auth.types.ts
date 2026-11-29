import type { Request } from 'express';
import type { UserRole } from '../generated/prisma/client.js';

export const USER_ROLES = ['user', 'moderator', 'admin'] as const satisfies readonly UserRole[];

/** The authenticated user attached to each request by the AuthGuard. */
export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  /** Google profile photo, or null. */
  avatarUrl: string | null;
  role: UserRole;
  /** role === 'admin'. */
  isAdmin: boolean;
  /** Admin or moderator: the panel beyond "waiting for access". */
  isStaff: boolean;
}

export function toAuthUser(user: { id: string; email: string; name: string | null; avatarUrl: string | null; role: UserRole }): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    role: user.role,
    isAdmin: user.role === 'admin',
    isStaff: user.role !== 'user',
  };
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionToken?: string;
}
