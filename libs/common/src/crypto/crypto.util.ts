import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

/**
 * Symmetric field-level encryption helpers for secrets at rest
 * (e.g. a project's `git_token`).
 *
 * Algorithm: AES-256-GCM — authenticated encryption that detects tampering.
 * Uses only Node's built-in `crypto` module (no paid service / cloud KMS).
 *
 * Wire format of an encrypted value (all parts base64, dot-separated):
 *
 *     v1.<iv>.<authTag>.<ciphertext>
 *
 * The `v1` prefix lets us evolve the scheme later without ambiguity.
 */

const SCHEME_PREFIX = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit nonce, the recommended size for GCM
const KEY_LENGTH = 32; // AES-256 => 32-byte key

/**
 * Derives a stable 32-byte key from the provided secret.
 *
 * Accepts either:
 *  - a 64-char hex string (interpreted as raw 32 bytes), or
 *  - any other string (hashed with SHA-256 to produce 32 bytes).
 *
 * This keeps configuration forgiving: operators can supply a strong random
 * hex key (recommended) or a passphrase.
 */
export function deriveKey(secret: string): Buffer {
  if (!secret) {
    throw new Error('Encryption secret is empty');
  }

  if (/^[0-9a-fA-F]{64}$/.test(secret)) {
    return Buffer.from(secret, 'hex');
  }

  return createHash('sha256').update(secret, 'utf8').digest();
}

/**
 * Encrypts a UTF-8 plaintext string. Returns the dot-separated wire format.
 * `null`/`undefined`/empty input is returned unchanged (nothing to protect).
 */
export function encryptSecret(
  plaintext: string | null | undefined,
  secret: string,
): string | null | undefined {
  if (plaintext === null || plaintext === undefined || plaintext === '') {
    return plaintext;
  }

  const key = deriveKey(secret);
  if (key.length !== KEY_LENGTH) {
    throw new Error('Derived encryption key has an invalid length');
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    SCHEME_PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join('.');
}

/**
 * Returns true when `value` looks like output of {@link encryptSecret}.
 * Used to stay backward-compatible with rows stored before encryption existed.
 */
export function isEncrypted(value: string | null | undefined): boolean {
  if (!value) return false;
  const parts = value.split('.');
  return parts.length === 4 && parts[0] === SCHEME_PREFIX;
}

/**
 * Decrypts a value produced by {@link encryptSecret}.
 *
 * - `null`/`undefined`/empty input is returned unchanged.
 * - A value that is not in the encrypted wire format is returned as-is, so
 *   legacy plaintext rows keep working during a migration window.
 * - A value in the correct format but that fails authentication throws.
 */
export function decryptSecret(
  value: string | null | undefined,
  secret: string,
): string | null | undefined {
  if (value === null || value === undefined || value === '') {
    return value;
  }

  if (!isEncrypted(value)) {
    // Legacy plaintext — return unchanged.
    return value;
  }

  const [, ivB64, authTagB64, ciphertextB64] = value.split('.');

  const key = deriveKey(secret);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return plaintext.toString('utf8');
}
