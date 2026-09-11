export interface KafkaEvent<T = unknown> {
  eventId: string;
  eventType: string;
  timestamp: string;
  source: string;
  data: T;
  metadata?: Record<string, unknown>;
}

export interface KafkaEventHandler<T = unknown> {
  handle(event: KafkaEvent<T>): Promise<void>;
}
