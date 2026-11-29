import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Opaque login sessions: a random token in the cookie, only its sha256 in the database. */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  private async ttlMs(): Promise<number> {
    return (await this.settings.get()).loginSessionDays * DAY_MS;
  }

  async create(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + (await this.ttlMs()));
    await this.prisma.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
    return { token, expiresAt };
  }

  /**
   * Returns the session's user id, or null when unknown/expired. Renews the expiry when less than half
   * of the TTL is left; `renewedUntil` tells the caller to refresh the cookie.
   */
  async validate(token: string): Promise<{ userId: string; renewedUntil: Date | null } | null> {
    const session = await this.prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!session) return null;
    const now = Date.now();
    if (session.expiresAt.getTime() <= now) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }
    const ttl = await this.ttlMs();
    if (session.expiresAt.getTime() - now < ttl / 2) {
      const expiresAt = new Date(now + ttl);
      // updateMany: a logout (or a block) may delete the session meanwhile; then the caller is simply signed out.
      const { count } = await this.prisma.session.updateMany({ where: { id: session.id }, data: { expiresAt } });
      if (count === 0) return null;
      return { userId: session.userId, renewedUntil: expiresAt };
    }
    return { userId: session.userId, renewedUntil: null };
  }

  async revoke(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
}
