import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AutomationModule } from './automation/automation.module.js';
import { AiModule } from './ai/ai.module.js';
import { BlogModule } from './blog/blog.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ChannelsModule } from './channels/channels.module.js';
import { NicheDiscoveryModule } from './discovery/discovery.module.js';
import { AppConfigModule } from './config/app-config.module.js';
import { GoogleModule } from './google/google.module.js';
import { HealthModule } from './health/health.module.js';
import { OverviewModule } from './overview/overview.module.js';
import { NichesModule } from './niches/niches.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SetupModule } from './setup/setup.module.js';
import { ThemesModule } from './themes/themes.module.js';
import { StepsModule } from './steps/steps.module.js';
import { UsersModule } from './users/users.module.js';
import { VideosModule } from './videos/videos.module.js';

@Module({
  imports: [AppConfigModule.forRoot(), ScheduleModule.forRoot(), PrismaModule, GoogleModule, SettingsModule, AiModule, UsersModule, NichesModule, ThemesModule, ChannelsModule, VideosModule, OverviewModule, StepsModule, NicheDiscoveryModule, AutomationModule, BlogModule, AuthModule, SetupModule, HealthModule],
})
export class AppModule {}
