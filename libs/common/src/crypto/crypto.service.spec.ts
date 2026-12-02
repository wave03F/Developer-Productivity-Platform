import { CryptoService } from './crypto.service';

describe('CryptoService', () => {
  const original = process.env.ENCRYPTION_KEY;

  afterEach(() => {
    if (original === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = original;
  });

  describe('when ENCRYPTION_KEY is set', () => {
    beforeEach(() => {
      process.env.ENCRYPTION_KEY = 'a'.repeat(64);
    });

    it('reports enabled', () => {
      expect(new CryptoService().isEnabled()).toBe(true);
    });

    it('round-trips a secret', () => {
      const svc = new CryptoService();
      const encrypted = svc.encrypt('ghp_token') as string;
      expect(encrypted).not.toContain('ghp_token');
      expect(svc.isEncrypted(encrypted)).toBe(true);
      expect(svc.decrypt(encrypted)).toBe('ghp_token');
    });
  });

  describe('when ENCRYPTION_KEY is unset', () => {
    beforeEach(() => {
      delete process.env.ENCRYPTION_KEY;
    });

    it('reports disabled', () => {
      expect(new CryptoService().isEnabled()).toBe(false);
    });

    it('passes values through unchanged', () => {
      const svc = new CryptoService();
      expect(svc.encrypt('ghp_token')).toBe('ghp_token');
      expect(svc.decrypt('ghp_token')).toBe('ghp_token');
    });
  });
});
