import { Module } from '@nestjs/common';
import { DiscoveryWeeklyJob } from './discovery-weekly.job.js';
import { DiscoveryController } from './discovery.controller.js';
import { DiscoveryService } from './discovery.service.js';
import { NicheReferencesController } from './niche-references.controller.js';

/** Named NicheDiscoveryModule: @nestjs/core already exports a DiscoveryModule. */
@Module({ controllers: [DiscoveryController, NicheReferencesController], providers: [DiscoveryService, DiscoveryWeeklyJob] })
export class NicheDiscoveryModule {}
