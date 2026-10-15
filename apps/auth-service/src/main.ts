import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AuthModule } from './auth.module';
import { AllExceptionsFilter, resolveCorsOrigin } from '@devflow/common';

async function bootstrap() {
  const logger = new Logger('AuthService');
  const app = await NestFactory.create(AuthModule);

  // Global prefix
  app.setGlobalPrefix('api/auth');

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Exception filter
  app.useGlobalFilters(new AllExceptionsFilter());

  // CORS
  app.enableCors({
    origin: resolveCorsOrigin(),
    credentials: true,
  });

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('DevFlow Auth Service')
    .setDescription('Authentication & authorization microservice')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('auth')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/auth/docs', app, document);

  const port = process.env.AUTH_SERVICE_PORT || 3001;
  await app.listen(port);

  logger.log(`🔐 Auth Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/auth/docs`);
}

bootstrap();
