import { resolve } from 'node:path';
import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppConfig } from './app-config.service.js';
import { parseEnv } from './env.schema.js';

@Module({})
export class AppConfigModule {
  /**
   * Loads and validates the environment; an invalid one rejects, so the app does not boot.
   * Natively the API runs from api/, so both api/.env and the root .env are read (the first one wins per
   * variable; real environment variables win over both). Tests (NODE_ENV=test) never read .env files.
   */
  static async forRoot(): Promise<DynamicModule> {
    const configModule = await ConfigModule.forRoot({
      envFilePath: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')],
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: parseEnv,
      // Read only the validated values: a blank variable (KEY= in .env or compose) must stay unset, not fall back to ''.
      skipProcessEnv: true,
    });
    return {
      module: AppConfigModule,
      global: true,
      imports: [configModule],
      providers: [AppConfig],
      exports: [AppConfig],
    };
  }
}
