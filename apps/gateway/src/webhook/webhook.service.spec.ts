import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics } from '@devflow/common';
import { WebhookService } from './webhook.service';

async function buildService(
  config: Record<string, string | undefined>,
): Promise<{ service: WebhookService; emit: jest.Mock }> {
  const emit = jest.fn().mockResolvedValue(undefined);
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      WebhookService,
      {
        provide: ConfigService,
        useValue: {
          get: jest.fn((key: string, def?: unknown) =>
            key in config ? config[key] : def,
          ),
        },
      },
      { provide: KafkaProducerService, useValue: { emit } },
    ],
  }).compile();

  return { service: module.get(WebhookService), emit };
}

describe('WebhookService', () => {
  afterEach(() => jest.clearAllMocks());

  describe('verifySignature', () => {
    it('skips verification when no secret is configured (dev mode)', async () => {
      const { service } = await buildService({});
      expect(service.verifySignature('{}', undefined)).toBe(true);
    });

    it('rejects when a secret is set but no signature is provided', async () => {
      const { service } = await buildService({ WEBHOOK_SECRET: 's3cret' });
      expect(service.verifySignature('{}', undefined)).toBe(false);
    });

    it('accepts a correct HMAC-SHA256 signature', async () => {
      const secret = 's3cret';
      const body = '{"projectId":"p1"}';
      const signature =
        'sha256=' +
        crypto.createHmac('sha256', secret).update(body).digest('hex');

      const { service } = await buildService({ WEBHOOK_SECRET: secret });
      expect(service.verifySignature(body, signature)).toBe(true);
    });

    it('rejects a tampered signature', async () => {
      const { service } = await buildService({ WEBHOOK_SECRET: 's3cret' });
      expect(service.verifySignature('{}', 'sha256=deadbeef')).toBe(false);
    });
  });

  describe('handlePullRequestOpened', () => {
    it('emits PR_OPENED with the diff for AI review', async () => {
      const { service, emit } = await buildService({});

      await service.handlePullRequestOpened({
        projectId: 'proj-1',
        prNumber: '42',
        prUrl: 'https://git/pr/42',
        diff: 'diff',
      });

      expect(emit).toHaveBeenCalledWith(
        KafkaTopics.PR_OPENED,
        expect.objectContaining({
          projectId: 'proj-1',
          prNumber: '42',
          diff: 'diff',
        }),
        'gateway-webhook',
      );
    });
  });

  describe('handlePush', () => {
    it('emits PUSH_RECEIVED', async () => {
      const { service, emit } = await buildService({});

      await service.handlePush({
        projectId: 'proj-1',
        ref: 'refs/heads/main',
        commitSha: 'abc123',
      });

      expect(emit).toHaveBeenCalledWith(
        KafkaTopics.PUSH_RECEIVED,
        expect.objectContaining({ projectId: 'proj-1', commitSha: 'abc123' }),
        'gateway-webhook',
      );
    });
  });
});
