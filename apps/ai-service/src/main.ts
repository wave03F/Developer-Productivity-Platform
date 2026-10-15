import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AiModule } from './ai.module';
import { AllExceptionsFilter, resolveCorsOrigin } from '@devflow/common';
import { buildKafkaTransportOptions } from '@devflow/kafka';

async function bootstrap() {
  const logger = new Logger('AIService');
  const app = await NestFactory.create(AiModule);

  app.setGlobalPrefix('api/ai');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: resolveCorsOrigin(), credentials: true });

  // ─── Kafka transport (Phase 2) ─────────────────────────────
  // Attach a Kafka microservice so @EventPattern handlers in the AiConsumer
  // receive PR_OPENED / BUILD_FINISHED events published by other services.
  // TLS/SASL for cloud brokers is derived from env vars (local PLAINTEXT by default).
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: buildKafkaTransportOptions({
      groupId: process.env.KAFKA_GROUP_ID || 'ai-consumer-group',
    }),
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

  // Start the Kafka consumer. If the broker is unreachable at boot (e.g. cloud
  // credentials not yet set), log and continue so the HTTP server — and its
  // health check — still come up instead of crash-looping.
  try {
    await app.startAllMicroservices();
    logger.log('📡 Kafka consumer connected');
  } catch (err) {
    logger.error(
      `Kafka consumer failed to start; continuing without it: ${
        (err as Error).message
      }`,
    );
  }

  const port = process.env.AI_SERVICE_PORT || 3004;
  await app.listen(port);
  logger.log(`🤖 AI Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/ai/docs`);
}

bootstrap();
