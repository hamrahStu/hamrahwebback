import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // article bodies are longer than the 100 KB default of the JSON reader
  app.useBodyParser('json', { limit: '1mb' });
  const proxies = Number(process.env.TRUST_PROXY ?? 0);
  if (proxies > 0) app.set('trust proxy', proxies);
  app.use(helmet());
  app.use(compression()); // JSON shrinks ~6x: the filter lists alone are ~90 KB
  app.enableCors({
    origin: (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  // Everything lives under /api, except the friendly root page at "/".
  app.setGlobalPrefix('api', { exclude: ['/'] });

  // Interactive API docs: development only (the page is open to anyone who can reach it).
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Hamrah Web API')
      .setDescription('Student admission platform backend. Use "Authorize" with an accessToken from /api/auth/login.')
      .setVersion('0.1')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
  }

  await app.listen(process.env.PORT ?? 4010);
}
await bootstrap();
