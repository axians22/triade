import { Controller, Get, HttpStatus, Logger, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators.js';
import { AppConfig } from '../config/app-config.service.js';
import { factoryReachable } from '../factory/money-printer.client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const DB_CHECK_TIMEOUT_MS = 3000;
export const FACTORY_CHECK_TIMEOUT_MS = 2000;

export type FactoryHealth = 'up' | 'down' | 'not_configured';
export type HealthStatus = ({ ok: true; database: 'up' } | { ok: false; database: 'down' }) & { factory: FactoryHealth };

/**
 * Liveness + database and factory state (ADR 0012). The status code follows the database only (200 or 503), so the
 * API stays healthy for compose while the factory is down; the factory state is reported in the body.
 */
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @Get()
  async check(@Res({ passthrough: true }) res: Pick<Response, 'status'>): Promise<HealthStatus> {
    const [database, factory] = await Promise.all([this.database(), this.factory()]);
    if (!database) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return database ? { ok: true, database: 'up', factory } : { ok: false, database: 'down', factory };
  }

  private async factory(): Promise<FactoryHealth> {
    const conf = this.config.factory;
    if (!conf) return 'not_configured';
    return (await factoryReachable(conf.url, FACTORY_CHECK_TIMEOUT_MS)) ? 'up' : 'down';
  }

  private async database(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('database check timed out')), DB_CHECK_TIMEOUT_MS);
    });
    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return true;
    } catch (err) {
      // Log only the error class: driver messages can carry hosts or credentials.
      this.logger.error(`Database health check failed (${err instanceof Error ? err.name : 'unknown'})`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
