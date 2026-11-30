import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ChannelsService } from './channels.service.js';

/** Hourly: moves channels to "expiring" (2 days left) and "expired" (7 days after the connection). */
@Injectable()
export class TokenStateJob {
  private readonly logger = new Logger(TokenStateJob.name);

  constructor(private readonly channels: ChannelsService) {}

  @Cron(CronExpression.EVERY_HOUR, { name: 'channel-token-state' })
  async run(): Promise<void> {
    try {
      const changed = await this.channels.refreshTokenStates();
      if (changed > 0) this.logger.log(`Token state changed on ${changed} channel(s)`);
    } catch (err) {
      this.logger.error(`Token state refresh failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }
}
