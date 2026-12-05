import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AiModule } from './ai/ai.module.js';
import { ChannelsModule } from './channels/channels.module.js';
import { NicheDiscoveryModule } from './discovery/discovery.module.js';
import { OriginGuard } from './common/security/origin.guard.js';
import { AppConfigModule } from './config/app-config.module.js';
import { GoogleModule } from './google/google.module.js';
import { HealthModule } from './health/health.module.js';
import { NichesModule } from './niches/niches.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { StepsModule } from './steps/steps.module.js';
import { VideosModule } from './videos/videos.module.js';
import { IdeasModule } from './ideas/ideas.module.js';

@Module({
  imports: [AppConfigModule.forRoot(), ScheduleModule.forRoot(), PrismaModule, GoogleModule, SettingsModule, AiModule, NichesModule, ChannelsModule, VideosModule, StepsModule, NicheDiscoveryModule, IdeasModule, HealthModule],
  providers: [{ provide: APP_GUARD, useClass: OriginGuard }],
})
export class AppModule {}
