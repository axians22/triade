import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { DiscoveryService } from './discovery.service.js';

/** Mondays 06:00 UTC: a Discovery run when Settings.discoveryWeekly is on and the YouTube key is set. */
@Injectable()
export class DiscoveryWeeklyJob {
  private readonly logger = new Logger(DiscoveryWeeklyJob.name);

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly settings: SettingsService,
    private readonly keys: ApiKeysService,
  ) {}

  @Cron('0 6 * * 1', { name: 'discovery-weekly', timeZone: 'UTC' })
  async run(): Promise<'started' | 'off' | 'no_key' | 'busy'> {
    try {
      if (!(await this.settings.get()).discoveryWeekly) return 'off';
      // Without a key every weekly run would only fail: skip quietly until the admin adds it.
      if ((await this.keys.resolve('youtube')) === null) {
        this.logger.log('Weekly Discovery skipped: no YouTube Data API key');
        return 'no_key';
      }
      await this.discovery.start('weekly');
      return 'started';
    } catch (err) {
      if (err instanceof AppException && err.code === ErrorCode.DISCOVERY_RUNNING) return 'busy';
      this.logger.error(`Weekly Discovery failed to start: ${err instanceof Error ? err.message : 'unknown error'}`);
      throw err;
    }
  }
}
