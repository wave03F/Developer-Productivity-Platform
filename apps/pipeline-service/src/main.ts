import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { PipelineModule } from './pipeline.module';
import { AllExceptionsFilter, resolveCorsOrigin } from '@devflow/common';

async function bootstrap() {
  const logger = new Logger('PipelineService');
  const app = await NestFactory.create(PipelineModule);

  app.setGlobalPrefix('api/pipelines');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: resolveCorsOrigin(), credentials: true });

  const config = new DocumentBuilder()
    .setTitle('DevFlow Pipeline Service')
    .setDescription('CI/CD pipeline engine microservice')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('pipelines')
    .addTag('runs')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/pipelines/docs', app, document);

  const port = process.env.PIPELINE_SERVICE_PORT || 3003;
  await app.listen(port);
  logger.log(`⚡ Pipeline Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/pipelines/docs`);
}

bootstrap();
