import {
  INestApplicationContext,
  Logger,
  NestApplicationOptions,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { NextFunction, Request, Response } from 'express';
import type { Server, ServerOptions } from 'socket.io';
import { EnvironmentEnum } from './environmentEnum';
import { createRequestCheck, RequestCheck } from './shared/request-check';

const logger = new Logger('Security');

/**
 * Body parsers are set in configureApp(): only JSON is read, so an HTML form posted by
 * another site arrives empty.
 */
export const APP_OPTIONS: NestApplicationOptions = { bodyParser: false };

/** Everything main.ts sets up on the app, shared with the e2e tests. */
export function configureApp(app: NestExpressApplication): void {
  const allowedHosts = (
    app.get(ConfigService).get<string>(EnvironmentEnum.ALLOWED_HOSTS) ?? ''
  ).split(',');
  const check = createRequestCheck(allowedHosts);
  // First, so that a refused request goes no further
  app.use((req: Request, res: Response, next: NextFunction) => {
    const refusal = check(req.headers);
    if (!refusal) {
      return next();
    }
    logger.warn(`Refused ${req.method} ${req.originalUrl}: ${refusal}`);
    res
      .status(403)
      .type('text/plain; charset=utf-8')
      .send(`Spooty refuse cette demande : ${refusal}.`);
  });
  app.useBodyParser('json');
  app.useWebSocketAdapter(new GuardedIoAdapter(app, check));
  app.setGlobalPrefix('api');
}

/** The websocket (socket.io) does not go through Express: same check, at the handshake. */
class GuardedIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly requestCheck: RequestCheck,
  ) {
    super(app);
  }

  override createIOServer(
    port: number | undefined,
    options?: ServerOptions,
  ): Server {
    return super.createIOServer(port, {
      ...options,
      allowRequest: (req, callback) => {
        const refusal = this.requestCheck(req.headers);
        if (refusal) {
          logger.warn(`Refused websocket: ${refusal}`);
        }
        callback(null, !refusal);
      },
    } as ServerOptions);
  }
}
