import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The built-in user's e-mail when ADMIN_EMAILS is empty. */
export const LOCAL_ADMIN_EMAIL = 'local@triade.local';
export const LOCAL_ADMIN_NAME = 'Local admin';

/**
 * Local mode (ADR 0014): there is no sign-in and every request acts as one built-in admin, a real users row so that
 * foreign keys (north author, channel owner, video author) keep working. Its e-mail is the first ADMIN_EMAILS entry
 * when set (so the same account matches a later Google sign-in), else local@triade.local.
 */
@Injectable()
export class LocalUserService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LocalUserService.name);
  private cachedId: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  get email(): string {
    return this.config.adminEmails[0] ?? LOCAL_ADMIN_EMAIL;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.localMode) return;
    try {
      await this.get();
      this.logger.warn('LOCAL MODE: no sign-in, every request is the built-in local admin. Never expose this server.');
    } catch (err) {
      this.logger.warn(`Could not create the local admin at boot (${err instanceof Error ? err.name : 'error'}); it is retried on the next request`);
    }
  }

  /** The local admin, created (or made admin again) when missing. */
  async get(): Promise<User> {
    if (this.cachedId) {
      const user = await this.prisma.user.findUnique({ where: { id: this.cachedId } });
      if (user?.role === 'admin') return user;
    }
    const email = this.email;
    const user = await this.prisma.user.upsert({
      where: { email },
      create: { email, name: LOCAL_ADMIN_NAME, role: 'admin' },
      update: { role: 'admin' },
    });
    this.cachedId = user.id;
    return user;
  }
}
