import {
  decryptSecret,
  deriveKey,
  encryptSecret,
  isEncrypted,
} from './crypto.util';

describe('crypto.util', () => {
  const hexKey = 'a'.repeat(64); // 64 hex chars => raw 32 bytes
  const passphrase = 'a-non-hex-passphrase';

  describe('deriveKey', () => {
    it('uses a 64-char hex string as raw 32 bytes', () => {
      expect(deriveKey(hexKey)).toHaveLength(32);
    });

    it('hashes a non-hex secret to 32 bytes', () => {
      expect(deriveKey(passphrase)).toHaveLength(32);
    });

    it('throws on an empty secret', () => {
      expect(() => deriveKey('')).toThrow();
    });
  });

  describe('encryptSecret / decryptSecret round-trip', () => {
    it('round-trips a value with the hex key', () => {
      const plaintext = 'ghp_SuperSecretToken123';
      const encrypted = encryptSecret(plaintext, hexKey) as string;
      expect(encrypted).not.toContain(plaintext);
      expect(decryptSecret(encrypted, hexKey)).toBe(plaintext);
    });

    it('round-trips a value with a passphrase secret', () => {
      const plaintext = 'glpat-abcdef';
      const encrypted = encryptSecret(plaintext, passphrase) as string;
      expect(decryptSecret(encrypted, passphrase)).toBe(plaintext);
    });

    it('produces a different ciphertext each time (random IV)', () => {
      const a = encryptSecret('same', hexKey);
      const b = encryptSecret('same', hexKey);
      expect(a).not.toBe(b);
      expect(decryptSecret(a, hexKey)).toBe('same');
      expect(decryptSecret(b, hexKey)).toBe('same');
    });

    it('emits the v1 dot-separated wire format', () => {
      const encrypted = encryptSecret('x', hexKey) as string;
      const parts = encrypted.split('.');
      expect(parts).toHaveLength(4);
      expect(parts[0]).toBe('v1');
    });
  });

  describe('null / empty passthrough', () => {
    it.each([null, undefined, ''])('returns %p unchanged on encrypt', (v) => {
      expect(encryptSecret(v as never, hexKey)).toBe(v);
    });

    it.each([null, undefined, ''])('returns %p unchanged on decrypt', (v) => {
      expect(decryptSecret(v as never, hexKey)).toBe(v);
    });
  });

  describe('isEncrypted', () => {
    it('recognises encrypted values', () => {
      const encrypted = encryptSecret('token', hexKey);
      expect(isEncrypted(encrypted)).toBe(true);
    });

    it('rejects plaintext and malformed values', () => {
      expect(isEncrypted('plaintext')).toBe(false);
      expect(isEncrypted('v1.only.three')).toBe(false);
      expect(isEncrypted('')).toBe(false);
      expect(isEncrypted(null)).toBe(false);
    });
  });

  describe('legacy & tamper handling', () => {
    it('returns legacy plaintext unchanged on decrypt', () => {
      expect(decryptSecret('legacy-plaintext', hexKey)).toBe(
        'legacy-plaintext',
      );
    });

    it('throws when an encrypted value is tampered with', () => {
      const encrypted = encryptSecret('token', hexKey) as string;
      const parts = encrypted.split('.');
      // Flip the ciphertext so GCM auth fails.
      parts[3] = Buffer.from('different-data').toString('base64');
      expect(() => decryptSecret(parts.join('.'), hexKey)).toThrow();
    });

    it('fails to decrypt with the wrong key', () => {
      const encrypted = encryptSecret('token', hexKey) as string;
      expect(() => decryptSecret(encrypted, 'b'.repeat(64))).toThrow();
    });
  });
});
