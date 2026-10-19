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

  private connected = false;

  async onModuleInit() {
    // Connect in the background. If the broker is unreachable at boot (e.g. the
    // cloud broker isn't ready or credentials are missing), log and continue so
    // the HTTP server — and its health check — still start instead of crashing.
    try {
      await this.kafkaClient.connect();
      this.connected = true;
      this.logger.log('Kafka producer connected');
    } catch (error) {
      this.connected = false;
      this.logger.error(
        `Kafka producer failed to connect; will retry on first emit: ${
          (error as Error).message
        }`,
      );
    }
  }

  /** Ensure the client is connected before emitting (lazy reconnect). */
  private async ensureConnected(): Promise<boolean> {
    if (this.connected) return true;
    try {
      await this.kafkaClient.connect();
      this.connected = true;
      this.logger.log('Kafka producer connected (lazy)');
      return true;
    } catch (error) {
      this.logger.error(
        `Kafka producer still unavailable: ${(error as Error).message}`,
      );
      return false;
    }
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
