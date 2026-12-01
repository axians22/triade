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

  /**
   * Creates the user on first login (by lowercase e-mail) and stamps lastLoginAt; name and photo refresh.
   * `admin`: the e-mail is in ADMIN_EMAILS, so the account is (or becomes) admin.
   */
  upsertOnLogin(email: string, name: string | null, avatarUrl: string | null = null, admin = false): Promise<User> {
    const now = new Date();
    const role = admin ? { role: 'admin' as const } : {};
    return this.prisma.user.upsert({
      where: { email },
      create: { email, name, avatarUrl, lastLoginAt: now, ...role },
      update: { lastLoginAt: now, ...(name ? { name } : {}), ...(avatarUrl ? { avatarUrl } : {}), ...role },
    });
  }
}
