import { Controller, Get } from '@nestjs/common';

export interface HealthStatus {
  ok: true;
}

/** Liveness check for compose healthchecks. */
@Controller('health')
export class HealthController {
  @Get()
  check(): HealthStatus {
    return { ok: true };
  }
}
