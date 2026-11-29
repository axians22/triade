import { Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/error-codes.js';
import type { Settings } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkRanges, type SettingsUpdate } from './settings.schema.js';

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

  /** Applies a validated patch; 400 when the merged values break a cross-field rule (min above max). */
  async update(patch: SettingsUpdate): Promise<Settings> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      const issues = checkRanges({ ...current, ...patch });
      if (issues.length > 0) throw AppException.validation(issues);
      return tx.settings.update({ where: { id: 1 }, data: patch });
    });
    this.cached = row;
    return row;
  }

  invalidate(): void {
    this.cached = null;
  }
}
