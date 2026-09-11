import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics } from '@devflow/common';

export interface GitPushPayload {
  projectId: string;
  ref?: string;
  commitSha?: string;
  pusher?: string;
}

export interface GitPullRequestPayload {
  projectId: string;
  action?: string;
  prNumber: string;
  prUrl?: string;
  diff?: string;
}

/**
 * Receives inbound Git provider webhooks and translates them into DevFlow
 * domain events on Kafka. Downstream, ai-service consumes `pr.opened` to run
 * an automatic code review.
 */
@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  /**
   * Verify the webhook signature (HMAC-SHA256) when a secret is configured.
   * Returns true when valid, or when no secret is set (dev mode — skip check).
   */
  verifySignature(rawBody: string, signature?: string): boolean {
    const secret = this.configService.get<string>('WEBHOOK_SECRET');
    if (!secret) {
      return true; // dev mode: no secret configured
    }
    if (!signature) {
      return false;
    }

    const expected =
      'sha256=' +
      crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    // Constant-time comparison to avoid timing attacks.
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async handlePullRequestOpened(payload: GitPullRequestPayload): Promise<void> {
    await this.kafkaProducer.emit(
      KafkaTopics.PR_OPENED,
      {
        projectId: payload.projectId,
        prNumber: payload.prNumber,
        prUrl: payload.prUrl ?? '',
        diff: payload.diff ?? '',
      },
      'gateway-webhook',
    );
    this.logger.log(
      `PR_OPENED emitted for project ${payload.projectId} PR #${payload.prNumber}`,
    );
  }

  async handlePush(payload: GitPushPayload): Promise<void> {
    await this.kafkaProducer.emit(
      KafkaTopics.PUSH_RECEIVED,
      {
        projectId: payload.projectId,
        ref: payload.ref ?? '',
        commitSha: payload.commitSha ?? '',
        pusher: payload.pusher ?? '',
      },
      'gateway-webhook',
    );
    this.logger.log(`PUSH_RECEIVED emitted for project ${payload.projectId}`);
  }
}
