import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import * as fs from 'fs';
import { resolve } from 'path';
import { EnvironmentEnum } from './environmentEnum';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { APP_OPTIONS, configureApp } from './setup';

const logger = new Logger('Bootstrap');

function ensureDownloadsFolder(): void {
  if (!process.env[EnvironmentEnum.DOWNLOADS_PATH]) {
    throw new Error('DOWNLOADS_PATH environment variable is missing');
  }
  const folderName = resolve(
    __dirname,
    process.env[EnvironmentEnum.DOWNLOADS_PATH],
  );
  fs.mkdirSync(folderName, { recursive: true });
  logger.log(`Downloads folder: ${folderName}`);
}

async function bootstrap() {
  ensureDownloadsFolder();
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    APP_OPTIONS,
  );
  configureApp(app);
  app.enableShutdownHooks();
  const port = Number(process.env[EnvironmentEnum.PORT] || 3000);
  // Only reachable from this computer by default: Spooty has no password.
  // Set HOST=0.0.0.0 to open it to the local network (Docker does).
  const host = process.env[EnvironmentEnum.HOST]?.trim() || '127.0.0.1';
  await app.listen(port, host);
  const shownHost = ['127.0.0.1', '0.0.0.0', '::'].includes(host)
    ? 'localhost'
    : host;
  logger.log(`Spooty is running on http://${shownHost}:${port}`);
}
bootstrap();
