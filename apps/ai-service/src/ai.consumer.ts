import { Injectable, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopics, KafkaEvent } from '@devflow/common';
import { ReviewService } from './services/review.service';
import { AnomalyService } from './services/anomaly.service';

interface PrOpenedData {
  projectId: string;
  prNumber: string;
  prUrl: string;
  diff: string;
}

interface BuildFinishedData {
  projectId: string;
  runId: string;
  duration: number;
}

/**
 * Kafka consumer for AI-driven reactions to platform events.
 *
 * Phase 2: subscribed topics are wired to the Kafka transport via
 * `@EventPattern`. Producers publish a {@link KafkaEvent} envelope
 * (`{ eventId, eventType, timestamp, source, data }`); the transport
 * deserializes the JSON `value`, so each handler receives that envelope,
 * unwraps the inner `data`, and forwards it to a topic-specific handler that
 * holds the logic and is covered by unit tests.
 */
@Injectable()
export class AiConsumer {
  private readonly logger = new Logger(AiConsumer.name);

  constructor(
    private readonly reviewService: ReviewService,
    private readonly anomalyService: AnomalyService,
  ) {}

  // ─── Kafka transport bindings (Phase 2) ───────────────────

  @EventPattern(KafkaTopics.PR_OPENED)
  async onPrOpened(@Payload() event: KafkaEvent<PrOpenedData>): Promise<void> {
    await this.handlePrOpened(this.unwrap<PrOpenedData>(event));
  }

  @EventPattern(KafkaTopics.BUILD_FINISHED)
  async onBuildFinished(@Payload() event: KafkaEvent<BuildFinishedData>): Promise<void> {
    await this.handleBuildFinished(this.unwrap<BuildFinishedData>(event));
  }

  // ─── Handlers (topic-agnostic, unit-testable) ─────────────

  /**
   * Trigger an automatic code review for a newly opened pull request.
   */
  async handlePrOpened(data: PrOpenedData): Promise<void> {
    this.logger.log(`Received PR_OPENED event for project ${data.projectId}`);

    await this.reviewService.reviewCode({
      projectId: data.projectId,
      prNumber: data.prNumber,
      prUrl: data.prUrl,
      diffContent: data.diff,
    });
  }

  /**
   * Analyze a finished build run for anomalies (e.g. duration spikes).
   */
  async handleBuildFinished(data: BuildFinishedData): Promise<void> {
    this.logger.log(`Received BUILD_FINISHED event for run ${data.runId}`);

    await this.anomalyService.analyzeBuildDuration(
      data.projectId,
      data.runId,
      data.duration,
    );
  }

  /**
   * Extract the domain payload from a Kafka event envelope.
   *
   * The producer always wraps data in a {@link KafkaEvent}, but be defensive:
   * if a raw payload (no envelope) arrives, treat it as the data itself.
   */
  private unwrap<T>(event: KafkaEvent<T>): T {
    if (event && typeof event === 'object' && 'data' in event && event.data) {
      return event.data;
    }
    return event as unknown as T;
  }
}
