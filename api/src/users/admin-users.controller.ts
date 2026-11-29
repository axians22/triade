import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminOnly, CurrentUser } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { AdminUsersService, USER_ROLES } from './admin-users.service.js';

export const MAX_USERS_PAGE_SIZE = 100;

const listQuery = z.strictObject({
  query: z.string().trim().max(200).optional(),
  role: z.enum(USER_ROLES).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_USERS_PAGE_SIZE).default(25),
});

const userId = new ZodValidationPipe(z.uuid());

const patchBody = z.strictObject({ role: z.enum(USER_ROLES) });

@AdminOnly()
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  /** Search by e-mail or name, optionally by role; most recent sign-in first (never signed in last). */
  @Get()
  list(@Query(new ZodValidationPipe(listQuery)) q: z.output<typeof listQuery>) {
    const { page, pageSize, query, role } = q;
    return this.users.list({ query: query || undefined, role }, page, pageSize);
  }

  @Patch(':id')
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id', userId) id: string,
    @Body(new ZodValidationPipe(patchBody)) body: z.output<typeof patchBody>,
  ) {
    return { user: await this.users.setRole(actor.id, id, body.role) };
  }
}
