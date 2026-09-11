import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Delivers transactional emails via SMTP.
 *
 * Phase 3: when SMTP credentials are configured (SMTP_HOST), emails are sent
 * through nodemailer. In development/test where no SMTP is configured, the
 * service degrades gracefully — it logs the email instead of failing, so the
 * rest of the notification pipeline keeps working.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST');
    this.from = this.configService.get<string>(
      'SMTP_FROM',
      'DevFlow <no-reply@devflow.local>',
    );

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: this.configService.get<number>('SMTP_PORT', 587),
        secure: this.configService.get<string>('SMTP_SECURE') === 'true',
        auth: this.buildAuth(),
      });
      this.logger.log(`SMTP transport configured (host: ${host})`);
    } else {
      this.transporter = null;
      this.logger.warn(
        'SMTP not configured — emails will be logged instead of sent (dev mode)',
      );
    }
  }

  /**
   * Send an email. Returns true when delivered (or logged in dev mode),
   * false when a configured transport fails to deliver.
   */
  async send(options: SendEmailOptions): Promise<boolean> {
    if (!this.transporter) {
      this.logger.log(
        `[DEV EMAIL] to=${options.to} subject="${options.subject}"`,
      );
      return true;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html ?? options.text,
      });
      this.logger.log(`Email sent to ${options.to}: "${options.subject}"`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to send email to ${options.to}: ${error}`);
      return false;
    }
  }

  private buildAuth(): { user: string; pass: string } | undefined {
    const user = this.configService.get<string>('SMTP_USER');
    const pass = this.configService.get<string>('SMTP_PASSWORD');
    return user && pass ? { user, pass } : undefined;
  }
}
