import {
  getKafkaConnectionConfig,
  buildKafkaTransportOptions,
} from './kafka-config';

describe('kafka-config', () => {
  const ENV_KEYS = [
    'KAFKA_BROKERS',
    'KAFKA_CLIENT_ID',
    'KAFKA_GROUP_ID',
    'KAFKA_SSL',
    'KAFKA_SASL_MECHANISM',
    'KAFKA_SASL_USERNAME',
    'KAFKA_SASL_PASSWORD',
  ];
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    ENV_KEYS.forEach((k) => {
      saved[k] = process.env[k];
      delete process.env[k];
    });
  });

  afterEach(() => {
    ENV_KEYS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
  });

  describe('getKafkaConnectionConfig', () => {
    it('defaults to local PLAINTEXT (no ssl, no sasl)', () => {
      const cfg = getKafkaConnectionConfig();
      expect(cfg.brokers).toEqual(['localhost:9094']);
      expect(cfg.clientId).toBe('devflow');
      expect(cfg.ssl).toBe(false);
      expect(cfg.sasl).toBeUndefined();
    });

    it('parses comma-separated brokers and trims whitespace', () => {
      process.env.KAFKA_BROKERS = 'a:9092, b:9092 ,c:9092';
      expect(getKafkaConnectionConfig().brokers).toEqual([
        'a:9092',
        'b:9092',
        'c:9092',
      ]);
    });

    it('enables TLS when KAFKA_SSL=true', () => {
      process.env.KAFKA_SSL = 'true';
      expect(getKafkaConnectionConfig().ssl).toBe(true);
    });

    it('attaches SASL only when mechanism + username + password are all set', () => {
      process.env.KAFKA_SASL_MECHANISM = 'scram-sha-256';
      process.env.KAFKA_SASL_USERNAME = 'user';
      process.env.KAFKA_SASL_PASSWORD = 'pass';

      expect(getKafkaConnectionConfig().sasl).toEqual({
        mechanism: 'scram-sha-256',
        username: 'user',
        password: 'pass',
      });
    });

    it('omits SASL when only partially configured', () => {
      process.env.KAFKA_SASL_MECHANISM = 'plain';
      process.env.KAFKA_SASL_USERNAME = 'user';
      // password missing
      expect(getKafkaConnectionConfig().sasl).toBeUndefined();
    });

    it('allows a groupId override', () => {
      expect(getKafkaConnectionConfig({ groupId: 'ai-consumer-group' }).groupId).toBe(
        'ai-consumer-group',
      );
    });
  });

  describe('buildKafkaTransportOptions', () => {
    it('produces local options without ssl/sasl keys by default', () => {
      const opts = buildKafkaTransportOptions();
      expect(opts?.client?.ssl).toBeUndefined();
      expect(opts?.client?.sasl).toBeUndefined();
      expect(opts?.producer?.allowAutoTopicCreation).toBe(true);
    });

    it('includes ssl + sasl when the cloud env vars are set', () => {
      process.env.KAFKA_SSL = 'true';
      process.env.KAFKA_SASL_MECHANISM = 'scram-sha-512';
      process.env.KAFKA_SASL_USERNAME = 'u';
      process.env.KAFKA_SASL_PASSWORD = 'p';

      const opts = buildKafkaTransportOptions({ groupId: 'g1' });
      expect(opts?.client?.ssl).toBe(true);
      expect(opts?.client?.sasl).toEqual({
        mechanism: 'scram-sha-512',
        username: 'u',
        password: 'p',
      });
      expect(opts?.consumer?.groupId).toBe('g1');
    });
  });
});
