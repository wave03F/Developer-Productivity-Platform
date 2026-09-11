import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AiModule } from './ai.module';
import { AllExceptionsFilter } from '@devflow/common';

async function bootstrap() {
  const logger = new Logger('AIService');
  const app = await NestFactory.create(AiModule);

  app.setGlobalPrefix('api/ai');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: '*', credentials: true });

  // ─── Kafka transport (Phase 2) ─────────────────────────────
  // Attach a Kafka microservice so @EventPattern handlers in the AiConsumer
  // receive PR_OPENED / BUILD_FINISHED events published by other services.
  const brokers = (process.env.KAFKA_BROKERS || 'localhost:9094').split(',');
  const clientId = process.env.KAFKA_CLIENT_ID || 'devflow';
  const groupId = process.env.KAFKA_GROUP_ID || 'ai-consumer-group';

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: { clientId, brokers },
      consumer: { groupId },
    },
  });

  const config = new DocumentBuilder()
    .setTitle('DevFlow AI Service')
    .setDescription('AI-powered code review, anomaly detection, and log summarization')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('review', 'AI code review')
    .addTag('anomaly', 'Build anomaly detection')
    .addTag('summarizer', 'Error log summarization')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/ai/docs', app, document);

  await app.startAllMicroservices();
  logger.log('📡 Kafka consumer connected');

  const port = process.env.AI_SERVICE_PORT || 3004;
  await app.listen(port);
  logger.log(`🤖 AI Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/ai/docs`);
}

bootstrap();
