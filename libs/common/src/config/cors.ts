/**
 * Resolve the CORS `origin` option from the `CORS_ORIGIN` environment variable.
 *
 * - Unset / empty  -> `true` (reflect request origin) for local development.
 * - "*"            -> allow all (explicit opt-in).
 * - comma list     -> an allowlist of exact origins for production.
 *
 * Returning an allowlist array lets the HTTP layer reject unapproved origins,
 * satisfying "configure CORS only for approved origins" in production while
 * keeping local development frictionless.
 */
export function resolveCorsOrigin(): boolean | string | string[] {
  const raw = process.env.CORS_ORIGIN?.trim();

  if (!raw) {
    return true; // dev: reflect request origin
  }
  if (raw === '*') {
    return '*';
  }

  const origins = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return origins.length === 1 ? origins[0] : origins;
}
