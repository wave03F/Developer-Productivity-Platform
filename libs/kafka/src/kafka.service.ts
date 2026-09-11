import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { v4 as uuid } from 'uuid';
import { KAFKA_CLIENT } from './kafka.constants';

/**
 * Duplicated here to avoid cross-library source dependency (TS6059).
 * The canonical version lives in @devflow/common.
 */
export interface KafkaEvent<T = unknown> {
  eventId: string;
  eventType: string;
  timestamp: string;
  source: string;
  data: T;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class KafkaProducerService implements OnModuleInit {
  private readonly logger = new Logger(KafkaProducerService.name);

  constructor(@Inject(KAFKA_CLIENT) private readonly kafkaClient: ClientKafka) {}

  async onModuleInit() {
    await this.kafkaClient.connect();
    this.logger.log('Kafka producer connected');
  }

  async emit<T>(topic: string, data: T, source: string): Promise<void> {
    const event: KafkaEvent<T> = {
      eventId: uuid(),
      eventType: topic,
      timestamp: new Date().toISOString(),
      source,
      data,
    };

    try {
      await this.kafkaClient.emit(topic, {
        key: event.eventId,
        value: JSON.stringify(event),
      });

      this.logger.debug(`Event emitted to ${topic}: ${event.eventId}`);
    } catch (error) {
      this.logger.error(`Failed to emit event to ${topic}: ${error}`);
      throw error;
    }
  }

  async emitWithKey<T>(topic: string, key: string, data: T, source: string): Promise<void> {
    const event: KafkaEvent<T> = {
      eventId: uuid(),
      eventType: topic,
      timestamp: new Date().toISOString(),
      source,
      data,
    };

    try {
      await this.kafkaClient.emit(topic, {
        key,
        value: JSON.stringify(event),
      });

      this.logger.debug(`Event emitted to ${topic} (key: ${key}): ${event.eventId}`);
    } catch (error) {
      this.logger.error(`Failed to emit event to ${topic}: ${error}`);
      throw error;
    }
  }
}
