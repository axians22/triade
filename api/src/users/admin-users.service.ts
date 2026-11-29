import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { USER_ROLES } from '../auth/auth.types.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import type { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { removesLastAdmin } from './users.domain.js';

export { USER_ROLES };

/** A user as the admin "Users" page sees it. */
export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserPage {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserFilters {
  query?: string;
  role?: UserRole;
}

const userSelect = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
  role: true,
  createdAt: true,
  lastLoginAt: true,
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

/** Admin user management: list with filters and change roles. There is always at least one admin. */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(filters: UserFilters, page: number, pageSize: number): Promise<AdminUserPage> {
    const where = this.where(filters);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: [{ lastLoginAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { users: rows.map(toView), total, page, pageSize };
  }

  private where(f: UserFilters): Prisma.UserWhereInput {
    const and: Prisma.UserWhereInput[] = [];
    if (f.query) and.push({ OR: [{ email: { contains: f.query, mode: 'insensitive' } }, { name: { contains: f.query, mode: 'insensitive' } }] });
    if (f.role) and.push({ role: f.role });
    return and.length ? { AND: and } : {};
  }

  /**
   * Gives `id` the new role; it counts on the user's next request (the guard reads it every time). Refuses
   * (409 last_admin) a change that would leave no admin, the actor's own role included.
   */
  async setRole(actorId: string, id: string, role: UserRole): Promise<AdminUser> {
    // Serializable: two admins demoting each other at the same time cannot both pass the count.
    const row = await this.prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({ where: { id }, select: { role: true } });
        if (!user) throw AppException.notFound('User not found');
        const admins = await tx.user.count({ where: { role: 'admin' } });
        if (removesLastAdmin(user.role, role, admins)) {
          throw new AppException(ErrorCode.LAST_ADMIN, 'There must be at least one admin. Make someone else admin first.', HttpStatus.CONFLICT);
        }
        return tx.user.update({ where: { id }, data: { role }, select: userSelect });
      },
      { isolationLevel: 'Serializable' },
    );
    this.logger.log(`Role changed to ${role} for user ${id} by ${actorId}`);
    return toView(row);
  }
}

function toView(r: UserRow): AdminUser {
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    avatarUrl: r.avatarUrl,
    role: r.role,
    createdAt: r.createdAt.toISOString(),
    lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
  };
}
