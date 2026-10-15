import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NotificationModule } from './notification.module';
import { AllExceptionsFilter, resolveCorsOrigin } from '@devflow/common';
import { buildKafkaTransportOptions } from '@devflow/kafka';

async function bootstrap() {
  const logger = new Logger('NotificationService');
  const app = await NestFactory.create(NotificationModule);

  app.setGlobalPrefix('api/notifications');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  // CORS: restrict to approved origins in production (CORS_ORIGIN), permissive
  // only when unset for local development.
  app.enableCors({ origin: resolveCorsOrigin(), credentials: true });

  // ─── Kafka transport (Phase 2) ─────────────────────────────
  // Attach a Kafka microservice so @EventPattern handlers in the
  // NotificationConsumer receive domain events published by other services.
  // TLS/SASL for cloud brokers is derived from env vars (local PLAINTEXT by default).
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: buildKafkaTransportOptions({
      groupId:
        process.env.KAFKA_GROUP_ID || 'notification-consumer-group',
    }),
  });

  const config = new DocumentBuilder()
    .setTitle('DevFlow Notification Service')
    .setDescription('Notification management microservice')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('notifications')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/notifications/docs', app, document);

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

  const port = process.env.NOTIFICATION_SERVICE_PORT || 3005;
  await app.listen(port);
  logger.log(`🔔 Notification Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/notifications/docs`);
}

bootstrap();
