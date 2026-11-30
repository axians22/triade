import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AppConfigModule } from './config/app-config.module.js';
import { HealthModule } from './health/health.module.js';
import { NichesModule } from './niches/niches.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SetupModule } from './setup/setup.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [AppConfigModule.forRoot(), PrismaModule, SettingsModule, AiModule, UsersModule, NichesModule, AuthModule, SetupModule, HealthModule],
})
export class AppModule {}
