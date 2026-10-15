import { resolveCorsOrigin } from './cors';

describe('resolveCorsOrigin', () => {
  const original = process.env.CORS_ORIGIN;

  afterEach(() => {
    if (original === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = original;
  });

  it('returns true (reflect origin) when CORS_ORIGIN is unset', () => {
    delete process.env.CORS_ORIGIN;
    expect(resolveCorsOrigin()).toBe(true);
  });

  it('returns true when CORS_ORIGIN is empty/whitespace', () => {
    process.env.CORS_ORIGIN = '   ';
    expect(resolveCorsOrigin()).toBe(true);
  });

  it('returns "*" when explicitly set to wildcard', () => {
    process.env.CORS_ORIGIN = '*';
    expect(resolveCorsOrigin()).toBe('*');
  });

  it('returns a single string for one configured origin', () => {
    process.env.CORS_ORIGIN = 'https://app.example.com';
    expect(resolveCorsOrigin()).toBe('https://app.example.com');
  });

  it('returns an allowlist array for multiple origins and trims whitespace', () => {
    process.env.CORS_ORIGIN =
      'https://app.example.com, https://admin.example.com ';
    expect(resolveCorsOrigin()).toEqual([
      'https://app.example.com',
      'https://admin.example.com',
    ]);
  });
});
