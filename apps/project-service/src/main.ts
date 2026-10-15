import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ProjectModule } from './project.module';
import { AllExceptionsFilter, resolveCorsOrigin } from '@devflow/common';

async function bootstrap() {
  const logger = new Logger('ProjectService');
  const app = await NestFactory.create(ProjectModule);

  app.setGlobalPrefix('api/projects');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: resolveCorsOrigin(), credentials: true });

  const config = new DocumentBuilder()
    .setTitle('DevFlow Project Service')
    .setDescription('Project & team management microservice')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('projects')
    .addTag('teams')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/projects/docs', app, document);

  const port = process.env.PROJECT_SERVICE_PORT || 3002;
  await app.listen(port);

  logger.log(`📁 Project Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/projects/docs`);
}

bootstrap();
