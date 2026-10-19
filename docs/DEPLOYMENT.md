# DevFlow — Deployment Guide

This guide covers building and deploying the six DevFlow services to the cloud.
It is **provider-agnostic**: anything that can run a Docker image, reach a
managed PostgreSQL, and reach a managed Kafka broker will work.

> Status: the repository is prepared for deployment (Dockerfiles, health checks,
> Kafka TLS/SASL, migration tooling, env templates). No cloud resources are
> provisioned by this repo. Provision and wire credentials yourself.

## Contents

- [Architecture recap](#architecture-recap)
- [Services & ports](#services--ports)
- [Build the Docker images](#build-the-docker-images)
- [Required environment variables](#required-environment-variables)
- [PostgreSQL](#postgresql)
- [Kafka](#kafka)
- [Deploy order](#deploy-order)
- [Health checks](#health-checks)
- [Local development still works](#local-development-still-works)
- [Zero-cost reality](#zero-cost-reality)

## Architecture recap

Six NestJS services behind an API Gateway, communicating over Kafka, each with
its own PostgreSQL database. See the root `README.md` for diagrams.

- **gateway** — public entry point; proxies `/api/<prefix>` to each service and
  receives Git webhooks (`/api/webhooks/*`). Kafka producer.
- **auth-service** — JWT auth, refresh rotation, password-reset events.
- **project-service** — projects & team members.
- **pipeline-service** — pipelines, runs; emits `build.*` events.
- **ai-service** — code review / anomaly / summaries; Kafka consumer.
- **notification-service** — notifications + email; Kafka consumer.

## Services & ports

| Service | Env port var | Default | Global prefix | Health URL |
| --- | --- | --- | --- | --- |
| gateway | `GATEWAY_PORT` | 3000 | `/api` | `/api/health` |
| auth-service | `AUTH_SERVICE_PORT` | 3001 | `/api/auth` | `/api/auth/health` |
| project-service | `PROJECT_SERVICE_PORT` | 3002 | `/api/projects` | `/api/projects/health` |
| pipeline-service | `PIPELINE_SERVICE_PORT` | 3003 | `/api/pipelines` | `/api/pipelines/health` |
| ai-service | `AI_SERVICE_PORT` | 3004 | `/api/ai` | `/api/ai/health` |
| notification-service | `NOTIFICATION_SERVICE_PORT` | 3005 | `/api/notifications` | `/api/notifications/health` |

All services bind `0.0.0.0` (NestJS default), so they are reachable inside a
container.

## Build the Docker images

A single parameterized multi-stage `Dockerfile` builds any service via the
`SERVICE` build arg:

```bash
docker build --build-arg SERVICE=gateway              -t devflow-gateway .
docker build --build-arg SERVICE=auth-service         -t devflow-auth .
docker build --build-arg SERVICE=project-service      -t devflow-project .
docker build --build-arg SERVICE=pipeline-service     -t devflow-pipeline .
docker build --build-arg SERVICE=ai-service           -t devflow-ai .
docker build --build-arg SERVICE=notification-service -t devflow-notification .
```

How it works:

1. **Builder stage** — `npm ci` against the committed lockfile, then
   `npx nx build <service>`. Nx + webpack emit `dist/apps/<service>/` with a
   trimmed `package.json` containing only that service's runtime dependencies
   (`generatePackageJson: true`).
2. **Runtime stage** — copies the built output, runs `npm install --omit=dev`,
   runs as the non-root `node` user, and starts with `node main.js`.

Run a built image (environment supplied by your platform's secret store):

```bash
docker run --env-file .env -p 3000:3000 devflow-gateway
```

## Required environment variables

Copy `.env.example` to `.env` for local use. In the cloud, set these through the
platform's secret/environment settings — **never commit real values**.

### Shared by all services

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `production` in the cloud |
| `CORS_ORIGIN` | Comma-separated allowlist of approved origins. Unset = reflect request origin (dev only). `*` = allow all |
| `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | DB connection |
| `DB_SSL` | `true` for managed Postgres (TLS) |
| `DB_SSL_STRICT` | `true` only with a verifiable CA chain |
| `DB_SYNCHRONIZE` | Leave unset/`false` in production |
| `KAFKA_BROKERS` | Comma-separated `host:port` |
| `KAFKA_CLIENT_ID` | Client id |
| `KAFKA_SSL` | `true` for cloud brokers |
| `KAFKA_SASL_MECHANISM` | `plain` \| `scram-sha-256` \| `scram-sha-512` |
| `KAFKA_SASL_USERNAME` / `KAFKA_SASL_PASSWORD` | SASL credentials |

### Per-database name

`POSTGRES_DB_AUTH`, `POSTGRES_DB_PROJECT`, `POSTGRES_DB_PIPELINE`,
`POSTGRES_DB_AI`, `POSTGRES_DB_NOTIFICATION`.

### Service-specific

| Service | Variables |
| --- | --- |
| gateway | `GATEWAY_PORT`, `THROTTLE_TTL`, `THROTTLE_LIMIT`, `WEBHOOK_SECRET` |
| auth-service | `JWT_SECRET`, `JWT_EXPIRATION`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRATION`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `FRONTEND_URL` |
| ai-service | `OPENAI_API_KEY`, `OPENAI_MODEL` (falls back to mock output when unset) |
| notification-service | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (logs instead of sending when `SMTP_HOST` unset) |

> `WEBHOOK_SECRET` enables HMAC-SHA256 verification of inbound Git webhooks.
> Leave unset only in development.

## PostgreSQL

Provision five databases (one per service) or point each service's
`POSTGRES_DB_*` at the appropriate database on your instance. Then apply
migrations as a separate step — see `docs/DATABASE_MIGRATIONS.md`.

Set `DB_SSL=true` for managed providers.

## Kafka

The services connect with kafkajs through NestJS's Kafka transport. For a cloud
broker:

```
KAFKA_BROKERS=<bootstrap-host>:<port>
KAFKA_SSL=true
KAFKA_SASL_MECHANISM=scram-sha-256   # match your provider
KAFKA_SASL_USERNAME=<key>
KAFKA_SASL_PASSWORD=<secret>
```

Topics are auto-created (`allowAutoTopicCreation: true`). If your provider
disables auto-creation, pre-create the topics listed under "Event-Driven
Communication" in the root `README.md` (e.g. `pr.opened`, `build.finished`,
`password.reset.requested`).

Event envelope, topic names, and consumer groups are unchanged from local
development. Consumer groups: `ai-consumer-group`, `notification-consumer-group`.

If the broker is unreachable at boot, the consumer services log the error and
still start their HTTP server (so health checks pass); they do not crash-loop.

## Deploy order

1. Provision PostgreSQL and Kafka; collect credentials.
2. Run database migrations (`docs/DATABASE_MIGRATIONS.md`).
3. Deploy `auth-service`, `project-service`, `pipeline-service`, `ai-service`,
   `notification-service` with their env vars.
4. Deploy `gateway` last, pointing its proxy at the service URLs.

The gateway's proxy resolves downstream service URLs from
`AUTH_SERVICE_PORT`-style host/port settings; in the cloud, set the gateway's
service-URL configuration to your deployed hostnames (see
`apps/gateway/src/proxy/proxy.service.ts`).

## Health checks

Point your platform's health check at each service's health URL above. They
return `200` with `{ status: "ok", service, timestamp, uptime }` and expose no
internal details.

## Local development still works

Nothing about local development changed:

```bash
npm run docker:infra   # Postgres, Redis, Kafka (PLAINTEXT), Kafka UI
npm run dev            # all six services via Nx
```

- Kafka TLS/SASL stay **off** unless the `KAFKA_SSL` / `KAFKA_SASL_*` vars are
  set, so local PLAINTEXT is unaffected.
- `DB_SSL` defaults to off; local Postgres stays plaintext.
- CORS reflects the request origin when `CORS_ORIGIN` is unset.
- `synchronize` still runs in development.

## Zero-cost reality

Running all six services always-on, plus managed Kafka and five Postgres
databases, is **not reliably free** on current free tiers (service-hour caps,
free-DB expiry, consumer services that must not sleep). This repo is prepared
for deployment but intentionally provisions nothing. See the conversation notes
/ `README.md` roadmap for the free-tier trade-offs before choosing a provider.

## Troubleshooting

### `npm ci` fails: "package.json and package-lock.json are not in sync"

If a Docker build reports missing packages (e.g. `Missing: chokidar from lock
file`), the committed `package-lock.json` has drifted from `package.json`
(commonly after adding a dependency). Fix it at the source:

```bash
npm install            # re-syncs package-lock.json
git add package-lock.json
git commit -m "chore: sync package-lock.json"
```

The Dockerfile also falls back to `npm install` automatically if `npm ci` fails,
so builds still succeed during a brief drift — but committing a synced lockfile
keeps builds fully reproducible.

### Docker Desktop: `500 Internal Server Error ... /_ping`

The Docker Desktop Linux engine was starting or briefly unavailable. Wait for
Docker Desktop to report "running" and re-run the build.

### `'#' is not recognized as an internal or external command`

A comment line (starting with `#`) was pasted into `cmd.exe`. Run only the
actual `docker build ...` commands; skip comment lines.
