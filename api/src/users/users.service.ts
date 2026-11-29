import { Injectable } from '@nestjs/common';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  /** Creates the user on first login (by lowercase e-mail) and stamps lastLoginAt; name and photo refresh. */
  upsertOnLogin(email: string, name: string | null, avatarUrl: string | null = null): Promise<User> {
    const now = new Date();
    return this.prisma.user.upsert({
      where: { email },
      create: { email, name, avatarUrl, lastLoginAt: now },
      update: { lastLoginAt: now, ...(name ? { name } : {}), ...(avatarUrl ? { avatarUrl } : {}) },
    });
  }
}
