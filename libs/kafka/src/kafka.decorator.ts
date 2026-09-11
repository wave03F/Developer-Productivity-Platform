import { applyDecorators } from '@nestjs/common';
import { MessagePattern, Transport } from '@nestjs/microservices';

/**
 * Decorator for Kafka event handlers
 * Usage: @KafkaSubscribe('user.created')
 */
export function KafkaSubscribe(topic: string) {
  return applyDecorators(MessagePattern(topic, Transport.KAFKA));
}
