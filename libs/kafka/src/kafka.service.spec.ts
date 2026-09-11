import { Test, TestingModule } from '@nestjs/testing';
import { KafkaProducerService } from './kafka.service';
import { KAFKA_CLIENT } from './kafka.constants';

describe('KafkaProducerService', () => {
  let service: KafkaProducerService;
  let client: { emit: jest.Mock; connect: jest.Mock };

  beforeEach(async () => {
    client = {
      emit: jest.fn().mockReturnValue(undefined),
      connect: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KafkaProducerService,
        { provide: KAFKA_CLIENT, useValue: client },
      ],
    }).compile();

    service = module.get(KafkaProducerService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('emit', () => {
    it('wraps the data in a KafkaEvent envelope with a JSON-encoded value', async () => {
      await service.emit('user.created', { userId: 'u-1' }, 'auth-service');

      expect(client.emit).toHaveBeenCalledTimes(1);
      const [topic, message] = client.emit.mock.calls[0];
      expect(topic).toBe('user.created');

      // The message key is the event id; the value is the serialized envelope.
      const envelope = JSON.parse(message.value);
      expect(message.key).toBe(envelope.eventId);
      expect(envelope).toEqual(
        expect.objectContaining({
          eventType: 'user.created',
          source: 'auth-service',
          data: { userId: 'u-1' },
        }),
      );
      expect(envelope.eventId).toEqual(expect.any(String));
      expect(envelope.timestamp).toEqual(expect.any(String));
    });

    it('generates a unique eventId per emit', async () => {
      await service.emit('a', {}, 'svc');
      await service.emit('a', {}, 'svc');

      const first = JSON.parse(client.emit.mock.calls[0][1].value).eventId;
      const second = JSON.parse(client.emit.mock.calls[1][1].value).eventId;
      expect(first).not.toBe(second);
    });

    it('propagates errors thrown by the underlying client', async () => {
      client.emit.mockImplementation(() => {
        throw new Error('broker down');
      });

      await expect(
        service.emit('user.created', {}, 'auth-service'),
      ).rejects.toThrow('broker down');
    });
  });

  describe('emitWithKey', () => {
    it('uses the caller-provided key while still wrapping the envelope', async () => {
      await service.emitWithKey('order.placed', 'order-42', { total: 9 }, 'orders');

      const [topic, message] = client.emit.mock.calls[0];
      expect(topic).toBe('order.placed');
      expect(message.key).toBe('order-42');

      const envelope = JSON.parse(message.value);
      expect(envelope.data).toEqual({ total: 9 });
      expect(envelope.source).toBe('orders');
    });
  });

  describe('onModuleInit', () => {
    it('connects the Kafka client', async () => {
      await service.onModuleInit();
      expect(client.connect).toHaveBeenCalledTimes(1);
    });
  });
});
