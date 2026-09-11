import { Injectable, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { NotificationService } from './notification.service';
import { EmailService } from './email.service';
import { NotificationType } from './entities/notification.entity';
import { KafkaTopics, KafkaEvent } from '@devflow/common';

/**
 * Shape of event payloads consumed to produce notifications.
 * Fields are optional because they vary by event topic.
 */
interface NotificationEventData {
  userId: string;
  ownerId: string;
  name?: string;
  projectId?: string;
  role?: string;
  triggeredBy?: string;
  status?: string;
  runId?: string;
  details?: string;
  email?: string;
  resetLink?: string;
  expiresAt?: string;
}

/**
 * Kafka consumer that turns domain events into user-facing notifications.
 *
 * Phase 2: each subscribed topic is wired to the Kafka transport via
 * `@EventPattern`. Producers publish a {@link KafkaEvent} envelope
 * (`{ eventId, eventType, timestamp, source, data }`); the transport
 * deserializes the JSON `value`, so each handler receives that envelope and
 * forwards the inner `data` (plus the topic) to {@link handleEvent}, which
 * holds the mapping logic and is covered by unit tests.
 */
@Injectable()
export class NotificationConsumer {
  private readonly logger = new Logger(NotificationConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly emailService: EmailService,
  ) {}

  // ─── Kafka transport bindings (Phase 2) ───────────────────
  // Each @EventPattern subscribes the consumer to a topic and delegates to the
  // topic-agnostic handleEvent() so mapping logic stays testable in isolation.

  @EventPattern(KafkaTopics.USER_CREATED)
  async onUserCreated(@Payload() event: KafkaEvent<NotificationEventData>): Promise<void> {
    await this.handleEvent(KafkaTopics.USER_CREATED, this.unwrap(event));
  }

  @EventPattern(KafkaTopics.PROJECT_CREATED)
  async onProjectCreated(@Payload() event: KafkaEvent<NotificationEventData>): Promise<void> {
    await this.handleEvent(KafkaTopics.PROJECT_CREATED, this.unwrap(event));
  }

  @EventPattern(KafkaTopics.MEMBER_ADDED)
  async onMemberAdded(@Payload() event: KafkaEvent<NotificationEventData>): Promise<void> {
    await this.handleEvent(KafkaTopics.MEMBER_ADDED, this.unwrap(event));
  }

  @EventPattern(KafkaTopics.BUILD_FINISHED)
  async onBuildFinished(@Payload() event: KafkaEvent<NotificationEventData>): Promise<void> {
    await this.handleEvent(KafkaTopics.BUILD_FINISHED, this.unwrap(event));
  }

  @EventPattern(KafkaTopics.ANOMALY_DETECTED)
  async onAnomalyDetected(@Payload() event: KafkaEvent<NotificationEventData>): Promise<void> {
    await this.handleEvent(KafkaTopics.ANOMALY_DETECTED, this.unwrap(event));
  }

  @EventPattern(KafkaTopics.PASSWORD_RESET_REQUESTED)
  async onPasswordResetRequested(
    @Payload() event: KafkaEvent<NotificationEventData>,
  ): Promise<void> {
    await this.handleEvent(KafkaTopics.PASSWORD_RESET_REQUESTED, this.unwrap(event));
  }

  /**
   * Extract the domain payload from a Kafka event envelope.
   *
   * The producer always wraps data in a {@link KafkaEvent}, but be defensive:
   * if a raw payload (no envelope) arrives, treat it as the data itself.
   */
  private unwrap(event: KafkaEvent<NotificationEventData>): NotificationEventData {
    if (event && typeof event === 'object' && 'data' in event && event.data) {
      return event.data;
    }
    return event as unknown as NotificationEventData;
  }

  /**
   * Process incoming Kafka events and create appropriate notifications.
   * Topic-agnostic mapping logic, invoked by the @EventPattern handlers above.
   */
  async handleEvent(topic: string, data: NotificationEventData): Promise<void> {
    this.logger.log(`Processing event: ${topic}`);

    switch (topic) {
      case KafkaTopics.USER_CREATED:
        await this.notificationService.create({
          userId: data.userId,
          type: NotificationType.SUCCESS,
          title: 'Welcome to DevFlow!',
          body: `Your account has been created successfully. Start by creating your first project.`,
          metadata: { event: topic },
        });
        break;

      case KafkaTopics.PROJECT_CREATED:
        await this.notificationService.create({
          userId: data.ownerId,
          type: NotificationType.SUCCESS,
          title: 'Project Created',
          body: `Project "${data.name}" has been created successfully.`,
          metadata: { event: topic, projectId: data.projectId },
        });
        break;

      case KafkaTopics.MEMBER_ADDED:
        await this.notificationService.create({
          userId: data.userId,
          type: NotificationType.INFO,
          title: 'Added to Project',
          body: `You've been added to a project as ${data.role}.`,
          metadata: { event: topic, projectId: data.projectId },
        });
        break;

      case KafkaTopics.BUILD_FINISHED:
        await this.notificationService.create({
          userId: data.triggeredBy || 'system',
          type: data.status === 'success' ? NotificationType.SUCCESS : NotificationType.ERROR,
          title: `Build ${data.status === 'success' ? 'Succeeded' : 'Failed'}`,
          body: `Pipeline run finished with status: ${data.status}`,
          metadata: { event: topic, runId: data.runId },
        });
        break;

      case KafkaTopics.ANOMALY_DETECTED:
        await this.notificationService.create({
          userId: 'system',
          type: NotificationType.WARNING,
          title: 'Anomaly Detected',
          body: data.details,
          metadata: { event: topic, projectId: data.projectId },
        });
        break;

      case KafkaTopics.PASSWORD_RESET_REQUESTED:
        await this.notificationService.create({
          userId: data.userId,
          type: NotificationType.INFO,
          title: 'Password Reset Requested',
          body: `We received a request to reset your password. Use the link below to choose a new password. If you didn't request this, you can ignore it.`,
          metadata: {
            event: topic,
            email: data.email,
            resetLink: data.resetLink,
            expiresAt: data.expiresAt,
          },
        });
        // Phase 3: deliver the reset link by email.
        if (data.email && data.resetLink) {
          await this.emailService.send({
            to: data.email,
            subject: 'Reset your DevFlow password',
            text:
              `We received a request to reset your password.\n\n` +
              `Reset it here: ${data.resetLink}\n\n` +
              `If you didn't request this, you can safely ignore this email.`,
          });
        }
        break;

      default:
        this.logger.warn(`Unhandled event: ${topic}`);
    }
  }
}
