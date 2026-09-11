import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ProxyService } from './proxy.service';

describe('ProxyService', () => {
  let service: ProxyService;

  const portByKey: Record<string, number> = {
    AUTH_SERVICE_PORT: 3001,
    PROJECT_SERVICE_PORT: 3002,
    PIPELINE_SERVICE_PORT: 3003,
    AI_SERVICE_PORT: 3004,
    NOTIFICATION_SERVICE_PORT: 3005,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProxyService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, def?: unknown) => portByKey[key] ?? def),
          },
        },
      ],
    }).compile();

    service = module.get(ProxyService);
  });

  describe('getServiceUrl', () => {
    it.each([
      ['auth', 'http://localhost:3001'],
      ['projects', 'http://localhost:3002'],
      ['pipelines', 'http://localhost:3003'],
      ['ai', 'http://localhost:3004'],
      ['notifications', 'http://localhost:3005'],
    ])('resolves the "%s" prefix to %s', (prefix, expected) => {
      expect(service.getServiceUrl(prefix)).toBe(expected);
    });

    it('returns null for an unknown prefix', () => {
      expect(service.getServiceUrl('does-not-exist')).toBeNull();
    });

    it('is case-sensitive on the prefix', () => {
      expect(service.getServiceUrl('AUTH')).toBeNull();
    });
  });

  describe('getAllServices', () => {
    it('registers all five downstream services', () => {
      const services = service.getAllServices();
      expect(services).toHaveLength(5);
      expect(services.map((s) => s.prefix).sort()).toEqual([
        'ai',
        'auth',
        'notifications',
        'pipelines',
        'projects',
      ]);
    });
  });
});
