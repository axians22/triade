import { Module } from '@nestjs/common';
import { DiscoveryWeeklyJob } from './discovery-weekly.job.js';
import { DiscoveryController } from './discovery.controller.js';
import { DiscoveryService } from './discovery.service.js';
import { ChannelSearchController } from './channel-search.controller.js';

/** Named NicheDiscoveryModule: @nestjs/core already exports a DiscoveryModule. */
@Module({ controllers: [DiscoveryController, ChannelSearchController], providers: [DiscoveryService, DiscoveryWeeklyJob] })
export class NicheDiscoveryModule {}
