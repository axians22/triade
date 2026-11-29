import { Controller, Get, HttpStatus, Logger, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const DB_CHECK_TIMEOUT_MS = 3000;

export type HealthStatus = { ok: true; database: 'up' } | { ok: false; database: 'down' };

/** Liveness + database check for compose healthchecks: 200 when the database answers, 503 otherwise. */
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(@Res({ passthrough: true }) res: Pick<Response, 'status'>): Promise<HealthStatus> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('database check timed out')), DB_CHECK_TIMEOUT_MS);
    });
    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return { ok: true, database: 'up' };
    } catch (err) {
      // Log only the error class: driver messages can carry hosts or credentials.
      this.logger.error(`Database health check failed (${err instanceof Error ? err.name : 'unknown'})`);
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { ok: false, database: 'down' };
    } finally {
      clearTimeout(timer);
    }
  }
}
