import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppConfig } from './config/app-config.service.js';

// An invalid environment rejects while AppModule loads: Nest logs the EnvValidationError
// (one line per variable, no values) and exits with code 1.
async function bootstrap(): Promise<void> {
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: true }));
  const config = app.get(AppConfig);
  app.useLogger(new ConsoleLogger({ json: true, logLevels: config.logLevels }));
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  Logger.log(`API listening on ${config.host}:${config.port}`, 'Bootstrap');
}

await bootstrap();
