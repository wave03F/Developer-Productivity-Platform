import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { EmailService } from './email.service';

jest.mock('nodemailer');

const mockedNodemailer = nodemailer as jest.Mocked<typeof nodemailer>;

/** Build an EmailService with a stubbed config lookup. */
async function buildService(
  config: Record<string, string | undefined>,
): Promise<EmailService> {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      EmailService,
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

  return module.get(EmailService);
}

describe('EmailService', () => {
  afterEach(() => jest.clearAllMocks());

  describe('dev mode (no SMTP configured)', () => {
    it('does not create a transport and logs instead of sending', async () => {
      const service = await buildService({});

      const result = await service.send({
        to: 'user@devflow.io',
        subject: 'Hello',
        text: 'Body',
      });

      // Degrades gracefully: reports success without a real transport.
      expect(result).toBe(true);
      expect(mockedNodemailer.createTransport).not.toHaveBeenCalled();
    });
  });

  describe('configured mode (SMTP_HOST set)', () => {
    it('sends through nodemailer and returns true on success', async () => {
      const sendMail = jest.fn().mockResolvedValue({ messageId: 'id-1' });
      mockedNodemailer.createTransport.mockReturnValue({
        sendMail,
      } as unknown as nodemailer.Transporter);

      const service = await buildService({
        SMTP_HOST: 'smtp.devflow.io',
        SMTP_FROM: 'DevFlow <no-reply@devflow.io>',
      });

      const result = await service.send({
        to: 'user@devflow.io',
        subject: 'Reset',
        text: 'link',
      });

      expect(result).toBe(true);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@devflow.io',
          subject: 'Reset',
          from: 'DevFlow <no-reply@devflow.io>',
        }),
      );
    });

    it('returns false when the transport throws', async () => {
      const sendMail = jest.fn().mockRejectedValue(new Error('smtp down'));
      mockedNodemailer.createTransport.mockReturnValue({
        sendMail,
      } as unknown as nodemailer.Transporter);

      const service = await buildService({ SMTP_HOST: 'smtp.devflow.io' });

      const result = await service.send({
        to: 'user@devflow.io',
        subject: 'Reset',
        text: 'link',
      });

      expect(result).toBe(false);
    });
  });
});
