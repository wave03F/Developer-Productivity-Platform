import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { OpenAiService } from './openai.service';

async function buildService(
  config: Record<string, string | undefined>,
): Promise<OpenAiService> {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      OpenAiService,
      {
        provide: ConfigService,
        useValue: {
          get: jest.fn((key: string, def?: unknown) =>
            key in config ? config[key] : def,
          ),
        },
      },
    ],
  }).compile();

  return module.get(OpenAiService);
}

describe('OpenAiService', () => {
  afterEach(() => jest.clearAllMocks());

  it('is disabled when no API key is configured', async () => {
    const service = await buildService({});
    expect(service.isEnabled).toBe(false);
  });

  it('treats the placeholder key as disabled', async () => {
    const service = await buildService({ OPENAI_API_KEY: 'sk-your-openai-api-key' });
    expect(service.isEnabled).toBe(false);
  });

  it('is enabled with a real-looking key', async () => {
    const service = await buildService({ OPENAI_API_KEY: 'sk-live-abc123' });
    expect(service.isEnabled).toBe(true);
  });

  it('completeJson returns null when disabled (callers fall back to mock)', async () => {
    const service = await buildService({});
    const result = await service.completeJson('system', 'user');
    expect(result).toBeNull();
  });
});
