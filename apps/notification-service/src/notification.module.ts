import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@devflow/database';
import { KafkaModule } from '@devflow/kafka';
import { HealthController } from '@devflow/common';
import { Notification } from './entities/notification.entity';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { NotificationConsumer } from './notification.consumer';
import { EmailService } from './email.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule.forRoot({
      database: 'devflow_notification',
      entities: [Notification],
    }),
    TypeOrmModule.forFeature([Notification]),
    KafkaModule.forRoot(),
  ],
  controllers: [NotificationController, HealthController],
  providers: [NotificationService, NotificationConsumer, EmailService],
})
export class NotificationModule {}
