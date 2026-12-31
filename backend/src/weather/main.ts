import 'dotenv/config'; // reads backend/.env in development; in production the environment is provided by the platform
import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { validateEnv } from './config';
import { LoggingInterceptor } from './common/logging.interceptor';

async function bootstrap() {
  const log = new Logger('bootstrap'), errs = validateEnv(process.env);
  if (errs.length) {
    if (process.env.NODE_ENV === 'production') throw new Error('Invalid configuration: ' + errs.join('; '));
    errs.forEach((e) => log.warn(e));
  }
  if (process.env.NODE_ENV === 'production' && !process.env.SMTP_URL) log.warn('SMTP_URL is not set: password reset emails will not be sent');
  if (process.env.SENTRY_DSN) { // optional: `npm i @sentry/node` to enable error tracking
    try { require('@sentry/node').init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.1 }); } catch { log.warn('SENTRY_DSN is set but @sentry/node is not installed'); }
  }
  const app = await NestFactory.create(AppModule);
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', 1); // real client IPs behind nginx, so rate limits are per user
  app.use(helmet());
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new LoggingInterceptor());
  app.enableShutdownHooks();
  await app.listen(4000);
}
bootstrap();
