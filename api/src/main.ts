import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap(): Promise<void> {
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: true }));
  app.useLogger(new ConsoleLogger({ json: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3340);
  const host = process.env.HOST ?? '127.0.0.1';
  await app.listen(port, host);
  Logger.log(`API listening on ${host}:${port}`, 'Bootstrap');
}

await bootstrap();
