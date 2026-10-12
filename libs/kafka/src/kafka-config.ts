import type { KafkaOptions } from '@nestjs/microservices';

/**
 * Supported SASL mechanisms. Cloud brokers (Aiven, Confluent, Redpanda Cloud)
 * typically use SCRAM; `plain` is also accepted.
 */
type SaslMechanism = 'plain' | 'scram-sha-256' | 'scram-sha-512';

/**
 * SASL config shaped as kafkajs' discriminated union (mechanism literal bound
 * to username/password), so it is assignable to the transport client options.
 */
type SaslConfig =
  | { mechanism: 'plain'; username: string; password: string }
  | { mechanism: 'scram-sha-256'; username: string; password: string }
  | { mechanism: 'scram-sha-512'; username: string; password: string };

export interface KafkaConnectionConfig {
  clientId: string;
  groupId: string;
  brokers: string[];
  ssl: boolean;
  sasl?: SaslConfig;
}

const VALID_MECHANISMS: readonly SaslMechanism[] = [
  'plain',
  'scram-sha-256',
  'scram-sha-512',
];

/**
 * Build Kafka connection settings from environment variables.
 *
 * Local development (docker-compose, PLAINTEXT) needs no TLS/SASL, so those
 * stay disabled unless explicitly configured. Cloud brokers set
 * `KAFKA_SSL=true` and the `KAFKA_SASL_*` variables.
 *
 * Env vars:
 * - KAFKA_BROKERS         comma-separated host:port (default localhost:9094)
 * - KAFKA_CLIENT_ID       client id (default devflow)
 * - KAFKA_GROUP_ID        consumer group id (default devflow-consumer-group)
 * - KAFKA_SSL             "true" to enable TLS (default false)
 * - KAFKA_SASL_MECHANISM  plain | scram-sha-256 | scram-sha-512
 * - KAFKA_SASL_USERNAME   SASL username
 * - KAFKA_SASL_PASSWORD   SASL password
 */
export function getKafkaConnectionConfig(
  overrides: Partial<Pick<KafkaConnectionConfig, 'groupId'>> = {},
): KafkaConnectionConfig {
  const brokers = (process.env.KAFKA_BROKERS || 'localhost:9094')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);

  const ssl = process.env.KAFKA_SSL === 'true';

  const mechanism = process.env.KAFKA_SASL_MECHANISM;
  const username = process.env.KAFKA_SASL_USERNAME;
  const password = process.env.KAFKA_SASL_PASSWORD;

  const config: KafkaConnectionConfig = {
    clientId: process.env.KAFKA_CLIENT_ID || 'devflow',
    groupId:
      overrides.groupId ||
      process.env.KAFKA_GROUP_ID ||
      'devflow-consumer-group',
    brokers,
    ssl,
  };

  // Only attach SASL when fully configured with a valid mechanism —
  // avoids breaking local PLAINTEXT development.
  if (
    mechanism &&
    isValidMechanism(mechanism) &&
    username &&
    password
  ) {
    config.sasl = { mechanism, username, password } as SaslConfig;
  }

  return config;
}

function isValidMechanism(value: string): value is SaslMechanism {
  return (VALID_MECHANISMS as readonly string[]).includes(value);
}

/**
 * Build the NestJS Kafka transport options object (used by both the producer
 * client registration and the consumer microservice bootstrap), so TLS/SASL
 * behavior is identical across producers and consumers.
 */
export function buildKafkaTransportOptions(
  overrides: Partial<Pick<KafkaConnectionConfig, 'groupId'>> = {},
): KafkaOptions['options'] {
  const cfg = getKafkaConnectionConfig(overrides);

  return {
    client: {
      clientId: cfg.clientId,
      brokers: cfg.brokers,
      ...(cfg.ssl ? { ssl: true } : {}),
      ...(cfg.sasl ? { sasl: cfg.sasl } : {}),
    },
    consumer: {
      groupId: cfg.groupId,
    },
    producer: {
      allowAutoTopicCreation: true,
    },
  };
}
