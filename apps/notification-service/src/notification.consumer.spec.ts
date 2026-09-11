import { Test, TestingModule } from '@nestjs/testing';
import { KafkaTopics } from '@devflow/common';
import { NotificationConsumer } from './notification.consumer';
import { NotificationService } from './notification.service';
import { EmailService } from './email.service';
import { NotificationType } from './entities/notification.entity';

describe('NotificationConsumer', () => {
  let consumer: NotificationConsumer;
  let notificationService: { create: jest.Mock };
  let emailService: { send: jest.Mock };

  beforeEach(async () => {
    notificationService = { create: jest.fn().mockResolvedValue(undefined) };
    emailService = { send: jest.fn().mockResolvedValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationConsumer,
        { provide: NotificationService, useValue: notificationService },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    consumer = module.get(NotificationConsumer);
  });

  afterEach(() => jest.clearAllMocks());

  it('maps USER_CREATED to a SUCCESS welcome notification for the new user', async () => {
    await consumer.handleEvent(KafkaTopics.USER_CREATED, {
      userId: 'user-1',
      ownerId: '',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: NotificationType.SUCCESS,
        title: 'Welcome to DevFlow!',
      }),
    );
  });

  it('maps PROJECT_CREATED to a SUCCESS notification addressed to the owner', async () => {
    await consumer.handleEvent(KafkaTopics.PROJECT_CREATED, {
      userId: '',
      ownerId: 'owner-9',
      name: 'DevFlow API',
      projectId: 'proj-1',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-9',
        type: NotificationType.SUCCESS,
        title: 'Project Created',
        metadata: { event: KafkaTopics.PROJECT_CREATED, projectId: 'proj-1' },
      }),
    );
  });

  it('maps MEMBER_ADDED to an INFO notification for the added member', async () => {
    await consumer.handleEvent(KafkaTopics.MEMBER_ADDED, {
      userId: 'member-2',
      ownerId: '',
      role: 'admin',
      projectId: 'proj-1',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'member-2',
        type: NotificationType.INFO,
        title: 'Added to Project',
      }),
    );
  });

  it('maps a successful BUILD_FINISHED to a SUCCESS notification', async () => {
    await consumer.handleEvent(KafkaTopics.BUILD_FINISHED, {
      userId: '',
      ownerId: '',
      triggeredBy: 'user-3',
      status: 'success',
      runId: 'run-1',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-3',
        type: NotificationType.SUCCESS,
        title: 'Build Succeeded',
      }),
    );
  });

  it('maps a failed BUILD_FINISHED to an ERROR notification and falls back to "system" user', async () => {
    await consumer.handleEvent(KafkaTopics.BUILD_FINISHED, {
      userId: '',
      ownerId: '',
      status: 'failed',
      runId: 'run-2',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'system',
        type: NotificationType.ERROR,
        title: 'Build Failed',
      }),
    );
  });

  it('maps ANOMALY_DETECTED to a WARNING notification for the system user', async () => {
    await consumer.handleEvent(KafkaTopics.ANOMALY_DETECTED, {
      userId: '',
      ownerId: '',
      projectId: 'proj-7',
      details: 'Build duration 200% above average',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'system',
        type: NotificationType.WARNING,
        title: 'Anomaly Detected',
        body: 'Build duration 200% above average',
      }),
    );
  });

  it('maps PASSWORD_RESET_REQUESTED to an INFO notification carrying the reset link in metadata', async () => {
    await consumer.handleEvent(KafkaTopics.PASSWORD_RESET_REQUESTED, {
      userId: 'user-1',
      ownerId: '',
      email: 'john@devflow.io',
      resetLink: 'http://localhost:3000/reset-password?token=reset-token-abc',
      expiresAt: '2026-09-11T14:00:00.000Z',
    });

    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: NotificationType.INFO,
        title: 'Password Reset Requested',
        metadata: expect.objectContaining({
          event: KafkaTopics.PASSWORD_RESET_REQUESTED,
          resetLink: 'http://localhost:3000/reset-password?token=reset-token-abc',
          expiresAt: '2026-09-11T14:00:00.000Z',
        }),
      }),
    );

    // Phase 3: the reset link is also delivered by email.
    expect(emailService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'john@devflow.io',
        subject: expect.stringContaining('Reset your DevFlow password'),
        text: expect.stringContaining(
          'http://localhost:3000/reset-password?token=reset-token-abc',
        ),
      }),
    );
  });

  it('does not send an email for password reset when the email is missing', async () => {
    await consumer.handleEvent(KafkaTopics.PASSWORD_RESET_REQUESTED, {
      userId: 'user-1',
      ownerId: '',
      resetLink: 'http://localhost:3000/reset-password?token=abc',
    });

    expect(notificationService.create).toHaveBeenCalled();
    expect(emailService.send).not.toHaveBeenCalled();
  });

  it('does not send an email for non-reset events', async () => {
    await consumer.handleEvent(KafkaTopics.USER_CREATED, {
      userId: 'user-1',
      ownerId: '',
    });

    expect(emailService.send).not.toHaveBeenCalled();
  });

  it('ignores unknown topics without creating a notification', async () => {
    await consumer.handleEvent('some.unhandled.topic', {
      userId: 'user-1',
      ownerId: '',
    });

    expect(notificationService.create).not.toHaveBeenCalled();
  });

  // ─── Phase 2: Kafka transport bindings ───────────────────
  describe('Kafka transport bindings (@EventPattern)', () => {
    const envelope = <T>(data: T) => ({
      eventId: 'evt-1',
      eventType: 'test',
      timestamp: '2026-09-11T13:00:00.000Z',
      source: 'test-service',
      data,
    });

    it('onUserCreated unwraps the envelope and creates a welcome notification', async () => {
      await consumer.onUserCreated(
        envelope({ userId: 'user-1', ownerId: '' }),
      );

      expect(notificationService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          type: NotificationType.SUCCESS,
          title: 'Welcome to DevFlow!',
        }),
      );
    });

    it('onProjectCreated forwards owner + project data from the envelope', async () => {
      await consumer.onProjectCreated(
        envelope({
          userId: '',
          ownerId: 'owner-9',
          name: 'DevFlow API',
          projectId: 'proj-1',
        }),
      );

      expect(notificationService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'owner-9',
          type: NotificationType.SUCCESS,
          title: 'Project Created',
        }),
      );
    });

    it('onBuildFinished maps a failed build to an ERROR notification', async () => {
      await consumer.onBuildFinished(
        envelope({ userId: '', ownerId: '', status: 'failed', runId: 'run-2' }),
      );

      expect(notificationService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'system',
          type: NotificationType.ERROR,
          title: 'Build Failed',
        }),
      );
    });

    it('onPasswordResetRequested carries the reset link from the envelope into metadata', async () => {
      await consumer.onPasswordResetRequested(
        envelope({
          userId: 'user-1',
          ownerId: '',
          email: 'john@devflow.io',
          resetLink: 'http://localhost:3000/reset-password?token=reset-token-abc',
          expiresAt: '2026-09-11T14:00:00.000Z',
        }),
      );

      expect(notificationService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          type: NotificationType.INFO,
          title: 'Password Reset Requested',
          metadata: expect.objectContaining({
            resetLink: 'http://localhost:3000/reset-password?token=reset-token-abc',
          }),
        }),
      );
    });

    it('is resilient to a raw payload that is not wrapped in an envelope', async () => {
      // Defensive path: some producers may emit the data directly.
      await consumer.onUserCreated({
        userId: 'user-2',
        ownerId: '',
      } as never);

      expect(notificationService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-2',
          type: NotificationType.SUCCESS,
          title: 'Welcome to DevFlow!',
        }),
      );
    });
  });
});
