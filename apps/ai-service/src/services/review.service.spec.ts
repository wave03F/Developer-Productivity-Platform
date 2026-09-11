import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics } from '@devflow/common';
import { ReviewService } from './review.service';
import { OpenAiService } from './openai.service';
import { AiReview, ReviewSeverity } from '../entities/ai-review.entity';

describe('ReviewService', () => {
  let service: ReviewService;
  let reviewRepo: jest.Mocked<Repository<AiReview>>;
  let kafkaProducer: jest.Mocked<KafkaProducerService>;
  let openai: { completeJson: jest.Mock };

  beforeEach(async () => {
    openai = { completeJson: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReviewService,
        {
          provide: getRepositoryToken(AiReview),
          useValue: {
            create: jest.fn((v) => v),
            save: jest.fn((v) => ({ id: 'rev-1', ...v })),
          },
        },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        {
          provide: KafkaProducerService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: OpenAiService, useValue: openai },
      ],
    }).compile();

    service = module.get(ReviewService);
    reviewRepo = module.get(getRepositoryToken(AiReview));
    kafkaProducer = module.get(KafkaProducerService);
  });

  afterEach(() => jest.clearAllMocks());

  const dto = {
    projectId: 'proj-1',
    prNumber: '42',
    prUrl: 'https://git/pr/42',
    diffContent: 'diff --git a b\n+ new line',
  };

  it('falls back to a mock review when OpenAI is unavailable', async () => {
    openai.completeJson.mockResolvedValue(null);

    await service.reviewCode(dto as never);

    // Persisted with mock output — severity is INFO for a small diff.
    expect(reviewRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'proj-1',
        severity: ReviewSeverity.INFO,
      }),
    );
    expect(kafkaProducer.emit).toHaveBeenCalledWith(
      KafkaTopics.REVIEW_COMPLETED,
      expect.objectContaining({ projectId: 'proj-1', prNumber: '42' }),
      'ai-service',
    );
  });

  it('uses OpenAI output when available, mapping severity', async () => {
    openai.completeJson.mockResolvedValue({
      summary: 'Critical SQL injection risk found.',
      severity: 'critical',
      suggestions: ['Use parameterized queries'],
    });

    await service.reviewCode(dto as never);

    expect(reviewRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewResult: 'Critical SQL injection risk found.',
        severity: ReviewSeverity.CRITICAL,
        metadata: { suggestions: ['Use parameterized queries'] },
      }),
    );
  });

  it('falls back to mock when OpenAI returns a malformed object (no summary)', async () => {
    openai.completeJson.mockResolvedValue({ severity: 'critical' });

    await service.reviewCode(dto as never);

    // Malformed AI output ignored → mock severity (INFO) used instead.
    expect(reviewRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ severity: ReviewSeverity.INFO }),
    );
  });
});
