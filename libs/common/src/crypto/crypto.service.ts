import { Injectable, Logger } from '@nestjs/common';
import { decryptSecret, encryptSecret, isEncrypted } from './crypto.util';

/**
 * Injectable wrapper around the AES-256-GCM helpers in `crypto.util`.
 *
 * The key comes from the `ENCRYPTION_KEY` environment variable. When it is
 * unset (typical for local development) encryption is a no-op pass-through so
 * the app still runs — a warning is logged once. In production the key MUST be
 * set; otherwise secrets like `git_token` would be stored in plaintext.
 */
@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);
  private readonly key: string | undefined;
  private readonly enabled: boolean;

  constructor() {
    this.key = process.env.ENCRYPTION_KEY?.trim() || undefined;
    this.enabled = Boolean(this.key);

    if (!this.enabled) {
      this.logger.warn(
        'ENCRYPTION_KEY is not set — secrets will be stored in plaintext. ' +
          'Set ENCRYPTION_KEY before deploying to production.',
      );
    }
  }

  /** Whether a key is configured and encryption is active. */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** Encrypts a value, or returns it unchanged when no key is configured. */
  encrypt(value: string | null | undefined): string | null | undefined {
    if (!this.enabled || !this.key) return value;
    return encryptSecret(value, this.key);
  }

  /** Decrypts a value, or returns it unchanged when no key is configured. */
  decrypt(value: string | null | undefined): string | null | undefined {
    if (!this.enabled || !this.key) return value;
    return decryptSecret(value, this.key);
  }

  /** Re-exported helper: true when `value` is in the encrypted wire format. */
  isEncrypted(value: string | null | undefined): boolean {
    return isEncrypted(value);
  }
}
