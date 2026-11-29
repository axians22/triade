import { Injectable } from '@nestjs/common';
import type { Settings } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Reads the single settings row (id = 1), cached in memory and invalidated on every write. */
@Injectable()
export class SettingsService {
  private cached: Settings | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<Settings> {
    if (this.cached) return this.cached;
    const row = await this.prisma.settings.findUnique({ where: { id: 1 } });
    if (!row) throw new Error('Settings row is missing; run the seed (prisma db seed)');
    this.cached = row;
    return row;
  }

  invalidate(): void {
    this.cached = null;
  }
}
