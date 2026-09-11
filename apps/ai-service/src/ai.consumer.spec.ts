import { Test, TestingModule } from '@nestjs/testing';
import { KafkaTopics } from '@devflow/common';
import { AiConsumer } from './ai.consumer';
import { ReviewService } from './services/review.service';
import { AnomalyService } from './services/anomaly.service';

describe('AiConsumer', () => {
  let consumer: AiConsumer;
  let reviewService: { reviewCode: jest.Mock };
  let anomalyService: { analyzeBuildDuration: jest.Mock };

  beforeEach(async () => {
    reviewService = { reviewCode: jest.fn().mockResolvedValue(undefined) };
    anomalyService = {
      analyzeBuildDuration: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiConsumer,
        { provide: ReviewService, useValue: reviewService },
        { provide: AnomalyService, useValue: anomalyService },
      ],
    }).compile();

    consumer = module.get(AiConsumer);
  });

  afterEach(() => jest.clearAllMocks());

  // ─── Handler logic ───────────────────────────────────────

  describe('handlePrOpened', () => {
    it('triggers a code review, mapping diff → diffContent', async () => {
      await consumer.handlePrOpened({
        projectId: 'proj-1',
        prNumber: '42',
        prUrl: 'https://git/pr/42',
        diff: 'diff --git a b',
      });

      expect(reviewService.reviewCode).toHaveBeenCalledWith({
        projectId: 'proj-1',
        prNumber: '42',
        prUrl: 'https://git/pr/42',
        diffContent: 'diff --git a b',
      });
    });
  });

  describe('handleBuildFinished', () => {
    it('forwards project, run, and duration to anomaly analysis', async () => {
      await consumer.handleBuildFinished({
        projectId: 'proj-1',
        runId: 'run-9',
        duration: 720000,
      });

      expect(anomalyService.analyzeBuildDuration).toHaveBeenCalledWith(
        'proj-1',
        'run-9',
        720000,
      );
    });
  });

  // ─── Kafka transport bindings (@EventPattern) ────────────

  describe('Kafka transport bindings (@EventPattern)', () => {
    const envelope = <T>(data: T) => ({
      eventId: 'evt-1',
      eventType: 'test',
      timestamp: '2026-09-11T13:00:00.000Z',
      source: 'test-service',
      data,
    });

    it('onPrOpened unwraps the envelope before reviewing', async () => {
      await consumer.onPrOpened(
        envelope({
          projectId: 'proj-2',
          prNumber: '7',
          prUrl: 'https://git/pr/7',
          diff: 'patch',
        }),
      );

      expect(reviewService.reviewCode).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: 'proj-2', diffContent: 'patch' }),
      );
    });

    it('onBuildFinished unwraps the envelope before analyzing', async () => {
      await consumer.onBuildFinished(
        envelope({ projectId: 'proj-3', runId: 'run-3', duration: 500000 }),
      );

      expect(anomalyService.analyzeBuildDuration).toHaveBeenCalledWith(
        'proj-3',
        'run-3',
        500000,
      );
    });

    it('is resilient to a raw payload that is not wrapped in an envelope', async () => {
      await consumer.onBuildFinished({
        projectId: 'proj-4',
        runId: 'run-4',
        duration: 100,
      } as never);

      expect(anomalyService.analyzeBuildDuration).toHaveBeenCalledWith(
        'proj-4',
        'run-4',
        100,
      );
    });
  });
});
