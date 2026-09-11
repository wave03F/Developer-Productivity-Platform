import { Test, TestingModule } from '@nestjs/testing';
import { SummarizerService } from './summarizer.service';
import { OpenAiService } from './openai.service';

describe('SummarizerService', () => {
  let service: SummarizerService;
  let openai: { completeJson: jest.Mock };

  beforeEach(async () => {
    openai = { completeJson: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SummarizerService,
        { provide: OpenAiService, useValue: openai },
      ],
    }).compile();

    service = module.get(SummarizerService);
  });

  afterEach(() => jest.clearAllMocks());

  it('falls back to a mock summary when OpenAI is unavailable', async () => {
    openai.completeJson.mockResolvedValue(null);

    const result = await service.summarize({
      logContent: 'ERROR: something failed\nout of memory',
    });

    // Mock derives severity from keywords: OOM → critical.
    expect(result.severity).toBe('critical');
    expect(result.summary).toContain('Error log analysis');
    expect(result.originalLength).toBe('ERROR: something failed\nout of memory'.length);
  });

  it('uses OpenAI output when available', async () => {
    openai.completeJson.mockResolvedValue({
      text: 'DB connection pool exhausted.',
      causes: ['Too many concurrent queries'],
      fixes: ['Increase pool size'],
      severity: 'warning',
    });

    const result = await service.summarize({ logContent: 'timeout' });

    expect(result.summary).toBe('DB connection pool exhausted.');
    expect(result.possibleCauses).toEqual(['Too many concurrent queries']);
    expect(result.suggestedFixes).toEqual(['Increase pool size']);
    expect(result.severity).toBe('warning');
  });

  it('falls back to mock when OpenAI returns a malformed object (no text)', async () => {
    openai.completeJson.mockResolvedValue({ severity: 'warning' });

    const result = await service.summarize({ logContent: 'timeout occurred' });

    // Malformed AI output ignored → mock summary used.
    expect(result.summary).toContain('Error log analysis');
  });
});
