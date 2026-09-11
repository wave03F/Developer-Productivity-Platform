import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { KafkaModule } from '@devflow/kafka';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';

@Module({
  imports: [ConfigModule, KafkaModule.forRoot()],
  controllers: [WebhookController],
  providers: [WebhookService],
})
export class WebhookModule {}
