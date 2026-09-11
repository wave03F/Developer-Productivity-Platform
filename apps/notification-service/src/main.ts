import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NotificationModule } from './notification.module';
import { AllExceptionsFilter } from '@devflow/common';

async function bootstrap() {
  const logger = new Logger('NotificationService');
  const app = await NestFactory.create(NotificationModule);

  app.setGlobalPrefix('api/notifications');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: '*', credentials: true });

  // ─── Kafka transport (Phase 2) ─────────────────────────────
  // Attach a Kafka microservice so @EventPattern handlers in the
  // NotificationConsumer receive domain events published by other services.
  const brokers = (process.env.KAFKA_BROKERS || 'localhost:9094').split(',');
  const clientId = process.env.KAFKA_CLIENT_ID || 'devflow';
  const groupId = process.env.KAFKA_GROUP_ID || 'notification-consumer-group';

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: { clientId, brokers },
      consumer: { groupId },
    },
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

  await app.startAllMicroservices();
  logger.log('📡 Kafka consumer connected');

  const port = process.env.NOTIFICATION_SERVICE_PORT || 3005;
  await app.listen(port);
  logger.log(`🔔 Notification Service running on http://localhost:${port}`);
  logger.log(`📚 Swagger docs at http://localhost:${port}/api/notifications/docs`);
}

bootstrap();
