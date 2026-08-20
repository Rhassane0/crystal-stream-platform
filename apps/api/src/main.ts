import helmet from '@fastify/helmet';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ trustProxy: true }),
    { rawBody: true },
  );

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  app.setGlobalPrefix('v1');
  app
    .getHttpAdapter()
    .getInstance()
    .addHook(
      'onRequest',
      (
        request: { id: string },
        reply: { header: (name: string, value: string) => void },
        done: () => void,
      ) => {
        reply.header('x-request-id', request.id);
        done();
      },
    );
  app.enableCors({
    credentials: true,
    origin: [
      process.env.WEB_ORIGIN ?? 'http://localhost:3000',
      process.env.ADMIN_ORIGIN ?? 'http://localhost:3001',
    ],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
      whitelist: true,
    }),
  );
  app.enableShutdownHooks();

  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.ENABLE_SWAGGER === 'true'
  ) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('IPTV Platform API')
      .setDescription(
        'Private platform API. IPTV secrets are never returned by admin endpoints.',
      )
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );
  }

  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3002);
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
