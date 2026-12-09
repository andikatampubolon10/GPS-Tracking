import 'reflect-metadata';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ENV, type Env } from './config/env';
import { SocketAdapter } from './live/socket-adapter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const env = app.get<Env>(ENV);

  // Di produksi API berada di belakang reverse proxy (Caddy); IP asli dibutuhkan untuk rate limit.
  app.set('trust proxy', 1);
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.useWebSocketAdapter(new SocketAdapter(app, env.CORS_ORIGINS));
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();

  await app.listen(env.PORT);
}
void bootstrap();
