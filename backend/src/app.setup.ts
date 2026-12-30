import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import * as compression from 'compression';
import { allowOrigin } from './common/cors';

/** HTTP configuration shared by the server and the end-to-end tests. */
export function configureApp(app: NestExpressApplication): void {
  // Behind a proxy everyone would share its address, and with it one login limit. Only an
  // address in the named networks is believed when it says for whom it asks.
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

  // Resumes are still posted as base64 JSON, about a third larger than the file.
  app.useBodyParser('json', { limit: '15mb' });

  // Without a body Express leaves it undefined; handlers expect an empty object.
  app.use((request: { body?: unknown }, _response: unknown, next: () => void) => {
    request.body ??= {};
    next();
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());

  app.enableCors({
    origin: allowOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      forbidUnknownValues: false,
    }),
  );
}
