import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import * as fs from 'fs';
import { resolve } from 'path';
import { spawn } from 'child_process';
import { EnvironmentEnum } from './environmentEnum';

const logger = new Logger('Bootstrap');

function ensureDownloadsFolder(): void {
  if (!process.env[EnvironmentEnum.DOWNLOADS_PATH]) {
    throw new Error('DOWNLOADS_PATH environment variable is missing');
  }
  const folderName = resolve(__dirname, process.env[EnvironmentEnum.DOWNLOADS_PATH]);
  fs.mkdirSync(folderName, { recursive: true });
  logger.log(`Downloads folder: ${folderName}`);
}

function startRedisIfRequested(): void {
  // Note: Boolean('false') === true, so compare the string explicitly
  if (process.env[EnvironmentEnum.REDIS_RUN]?.trim().toLowerCase() !== 'true') {
    return;
  }
  const port = process.env[EnvironmentEnum.REDIS_PORT] || '6379';
  const redis = spawn('redis-server', ['--port', port, '--save', '', '--appendonly', 'no'], {
    stdio: 'ignore',
  });
  redis.on('error', (err) =>
    logger.error(`Unable to start redis-server (${err.message}). Install it (macOS: brew install redis) or set REDIS_RUN=false.`),
  );
  process.on('exit', () => redis.kill());
  ['SIGINT', 'SIGTERM'].forEach((signal) =>
    process.on(signal, () => {
      redis.kill();
      process.exit(0);
    }),
  );
}

async function bootstrap() {
  ensureDownloadsFolder();
  startRedisIfRequested();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  const port = process.env[EnvironmentEnum.PORT] || 3000;
  await app.listen(port);
  logger.log(`Spooty is running on http://localhost:${port}`);
}
bootstrap();
