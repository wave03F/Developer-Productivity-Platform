# DevFlow

> Developer Productivity Platform — CI/CD monitoring, AI code review, and team analytics.

DevFlow is a microservices platform built as an [Nx](https://nx.dev) monorepo with [NestJS](https://nestjs.com) and TypeScript. Services communicate over Kafka and follow a database-per-service pattern, all sitting behind a single API Gateway.

## Table of Contents

- [Architecture](#architecture)
- [Flow Diagrams](#flow-diagrams)
- [Data Model](#data-model)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Running the Services](#running-the-services)
- [API & Documentation](#api--documentation)
- [Event-Driven Communication](#event-driven-communication)
- [Deployment Topology](#deployment-topology)
- [Deployment](#deployment)
- [Development](#development)
- [Roadmap](#roadmap)

## Architecture

```
                       ┌─────────────┐
        Client ───────▶│   Gateway   │  :3000  (entry point · proxy · throttling · helmet)
                       └──────┬──────┘
             ┌────────────────┼────────────────┬──────────────┐
             ▼                ▼                 ▼              ▼
      ┌───────────┐   ┌────────────┐   ┌────────────┐  ┌──────────────┐
      │   auth    │   │  project   │   │  pipeline  │  │      ai      │
      │  :3001    │   │   :3002    │   │   :3003    │  │    :3004     │
      └─────┬─────┘   └─────┬──────┘   └─────┬──────┘  └──────┬───────┘
            │               │                │                │
            └───────────────┴───── Kafka ────┴────────────────┘
                                    │
                            ┌───────▼────────┐
                            │  notification  │  :3005  (WebSocket · BullMQ)
                            └────────────────┘

Infrastructure: PostgreSQL 16 (one DB per service) · Redis 7 · Kafka 3.7 (KRaft) · Kafka UI
```

Key patterns:

- **API Gateway** — a single entry point that proxies requests to the right service based on the URL prefix.
- **Database-per-service** — each service owns its own PostgreSQL database.
- **Event-driven** — services publish and consume domain events over Kafka.

## Flow Diagrams

The diagrams below use [Mermaid](https://mermaid.js.org) and render automatically on GitHub and most Markdown viewers.

### 1. Request routing through the Gateway

Every client call hits the Gateway first. It validates and secures the request, then proxies it to the target service based on the `/api/<prefix>` segment.

```mermaid
flowchart LR
    Client([Client])
    subgraph GW["API Gateway :3000"]
        direction TB
        H[helmet + cookieParser]
        V[ValidationPipe]
        P["ProxyController<br/>@All(':service/*')"]
        H --> V --> P
    end
    Client -->|"HTTP /api/&lt;prefix&gt;/*"| GW

    P -->|/api/auth| Auth[auth-service :3001]
    P -->|/api/projects| Project[project-service :3002]
    P -->|/api/pipelines| Pipeline[pipeline-service :3003]
    P -->|/api/ai| AI[ai-service :3004]
    P -->|/api/notifications| Notif[notification-service :3005]

    P -.->|unknown prefix| Err502[["502 Bad Gateway"]]
    P -.->|ECONNREFUSED| Err503[["503 Service Unavailable"]]
```

### 2. Authentication — login sequence

Login verifies the password with bcrypt, issues a JWT access + refresh token pair, stores a hash of the refresh token, and publishes a `user.login` event.

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as Gateway
    participant A as auth-service
    participant DB as PostgreSQL (auth)
    participant K as Kafka

    C->>G: POST /api/auth/login { email, password }
    G->>A: proxy request
    A->>DB: find user by email
    DB-->>A: user row
    A->>A: bcrypt.compare(password, hash)
    alt invalid credentials
        A-->>C: 401 Unauthorized
    else valid
        A->>A: sign access + refresh tokens
        A->>DB: store bcrypt hash of refresh token
        A->>K: emit user.login
        A-->>C: 200 { user, accessToken, refreshToken }
    end
```

### 3. Event-driven notifications

Services publish domain events to Kafka. The notification service consumes them and turns each event into a typed, user-facing notification delivered over WebSocket.

```mermaid
flowchart LR
    Auth["auth-service"] -->|"user.created<br/>password.reset.requested"| K((Kafka))
    Project[project-service] -->|"project.created<br/>member.added"| K
    AI[ai-service] -->|anomaly.detected| K

    K --> NC["NotificationConsumer<br/>@EventPattern → handleEvent()"]

    subgraph NS["notification-service :3005"]
        direction TB
        NC --> NSvc[NotificationService]
        NSvc --> NDB[(PostgreSQL<br/>notifications)]
        NSvc --> WS{{WebSocket / Socket.IO}}
    end

    WS -->|realtime push| Client([Client])
```

### 4. CI/CD pipeline monitoring

Pipeline runs progress through lifecycle events. A finished build fans out to AI analysis and to notifications.

```mermaid
sequenceDiagram
    autonumber
    participant SCM as Git / Webhook
    participant P as pipeline-service
    participant K as Kafka
    participant AI as ai-service
    participant N as notification-service

    SCM->>P: push.received / pr.opened
    P->>K: emit pipeline.triggered
    P->>K: emit build.started
    Note over P: run steps, emit build.step.updated
    P->>K: emit build.finished { status }

    K-->>AI: build.finished
    AI->>AI: analyze run, detect anomalies
    AI->>K: emit anomaly.detected (if any)

    K-->>N: build.finished
    N->>N: create SUCCESS / ERROR notification
    K-->>N: anomaly.detected
    N->>N: create WARNING notification
```

## Data Model

Each service owns its own database — there are **no cross-database foreign keys**. Services reference each other's records by ID (e.g. `owner_id`, `user_id`, `project_id`) and stay consistent through Kafka events. Relationships within a single service's database are shown below; all entities inherit `id` (UUID), `created_at`, and `updated_at` from a shared `BaseEntity`.

```mermaid
erDiagram
    %% ── auth database ──
    USERS {
        uuid id PK
        string email UK
        string password
        string name
        string avatar
        enum role
        string google_id UK
        string refresh_token
        string reset_password_token
        timestamptz reset_password_expires
    }

    %% ── project database ──
    PROJECTS {
        uuid id PK
        string name
        text description
        string git_url
        string git_provider
        string git_token
        jsonb settings
        uuid owner_id "→ users.id"
        boolean active
    }
    TEAM_MEMBERS {
        uuid id PK
        uuid project_id FK
        uuid user_id "→ users.id"
        enum role
        timestamptz joined_at
    }

    %% ── pipeline database ──
    PIPELINES {
        uuid id PK
        string name
        uuid project_id "→ projects.id"
        text yaml_config
        boolean active
        jsonb settings
    }
    PIPELINE_RUNS {
        uuid id PK
        uuid pipeline_id FK
        string triggered_by
        enum status
        enum trigger_type
        string commit_sha
        string branch
        int duration_ms
    }
    PIPELINE_STEPS {
        uuid id PK
        uuid run_id FK
        string stage_name
        string step_name
        enum status
        int sort_order
    }

    %% ── ai database ──
    AI_REVIEWS {
        uuid id PK
        uuid project_id "→ projects.id"
        string pr_number
        text diff_content
        text review_result
        enum severity
    }
    AI_ANOMALIES {
        uuid id PK
        uuid project_id "→ projects.id"
        enum type
        text description
        float confidence_score
        boolean resolved
    }

    %% ── notification database ──
    NOTIFICATIONS {
        uuid id PK
        uuid user_id "→ users.id"
        enum type
        string title
        text body
        jsonb metadata
        boolean read
        timestamptz read_at
    }

    PROJECTS ||--o{ TEAM_MEMBERS : "has"
    PIPELINES ||--o{ PIPELINE_RUNS : "has"
    PIPELINE_RUNS ||--o{ PIPELINE_STEPS : "has"
```

> Dashed references (`→ users.id`) are logical cross-service links kept in sync via events, not enforced database foreign keys.

## Tech Stack

| Area | Technology |
| --- | --- |
| Framework | NestJS 10 (Express platform) |
| Language | TypeScript 5.4 (strict mode) |
| Monorepo / Build | Nx 22, webpack (apps), tsc (libs) |
| Database | PostgreSQL 16, TypeORM 0.3 |
| Cache / Queue | Redis 7 (ioredis), BullMQ |
| Messaging | Apache Kafka 3.7 (KRaft), kafkajs |
| Auth | Passport (JWT, JWT-refresh, Google OAuth 2.0), bcrypt |
| Realtime | Socket.IO |
| API Docs | Swagger (`@nestjs/swagger`) |
| Security | helmet, rate limiting (`@nestjs/throttler`), cookie-parser |

## Project Structure

```
.
├── apps/
│   ├── gateway/              # API Gateway — routing & proxy (:3000)
│   ├── auth-service/         # Auth: JWT, Google OAuth, password reset (:3001)
│   ├── project-service/      # Project & member management (:3002)
│   ├── pipeline-service/     # CI/CD pipeline monitoring (:3003)
│   ├── ai-service/           # AI code review, anomaly detection, summaries (:3004)
│   └── notification-service/ # Realtime notifications (WebSocket + queue) (:3005)
├── libs/
│   ├── common/               # Shared DTOs, guards, decorators, filters, interceptors, entities
│   ├── database/             # Dynamic TypeORM DatabaseModule
│   └── kafka/                # Kafka module & service
├── docker/
│   └── init-multiple-dbs.sh  # Creates per-service databases on first boot
├── docker-compose.yml        # Postgres, Redis, Kafka, Kafka UI
└── .env.example              # Environment template
```

### Shared Libraries

- **`@devflow/common`** — `BaseEntity` (UUID + timestamps), pagination & response DTOs, `@CurrentUser`/`@Roles`/`@Public` decorators, `RolesGuard`, exception filter, logging & response-transform interceptors, and the `KafkaTopics` catalog.
- **`@devflow/database`** — `DatabaseModule.forRoot()` builds a per-service TypeORM connection. `synchronize` and query logging are enabled only in development; SSL is enabled in production.
- **`@devflow/kafka`** — `KafkaModule.forRoot()` and `KafkaService` for producing and consuming events.

## Getting Started

### Prerequisites

- Node.js 20+ (tested on 20 and 24)
- Docker & Docker Compose
- npm

### Installation

```bash
# 1. Install dependencies
npm install

# 2. Create your environment file
cp .env.example .env      # Windows: copy .env.example .env

# 3. Start infrastructure (Postgres, Redis, Kafka, Kafka UI)
npm run docker:infra
```

The Postgres container automatically creates one database per service on first boot via `docker/init-multiple-dbs.sh`:
`devflow_auth`, `devflow_project`, `devflow_pipeline`, `devflow_ai`, `devflow_notification`.

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed. Key groups:

| Group | Variables |
| --- | --- |
| Ports | `GATEWAY_PORT` (3000), `AUTH_SERVICE_PORT` (3001), `PROJECT_SERVICE_PORT` (3002), `PIPELINE_SERVICE_PORT` (3003), `AI_SERVICE_PORT` (3004), `NOTIFICATION_SERVICE_PORT` (3005) |
| Auth | `JWT_SECRET`, `JWT_EXPIRATION`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRATION`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` |
| AI | `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-4o`) |
| PostgreSQL | `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and per-service DB names |
| Redis | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` |
| Kafka | `KAFKA_BROKERS`, `KAFKA_CLIENT_ID`, `KAFKA_GROUP_ID` |

> Change all secrets before deploying to any shared or production environment.

## Running the Services

```bash
# Start everything in parallel (all 6 services)
npm run dev

# Or start a single service
npm run start:gateway
npm run start:auth
npm run start:project
npm run start:pipeline
npm run start:ai
npm run start:notification
```

Docker helpers:

```bash
npm run docker:up      # Start all containers
npm run docker:infra   # Start infra only (postgres, redis, kafka, kafka-ui)
npm run docker:down    # Stop all containers
```

## API & Documentation

All routes are served under an `/api` prefix. The Gateway proxies each prefix to its service:

| Prefix | Target service |
| --- | --- |
| `/api/auth` | auth-service |
| `/api/projects` | project-service |
| `/api/pipelines` | pipeline-service |
| `/api/ai` | ai-service |
| `/api/notifications` | notification-service |

Swagger documentation:

- Gateway (aggregated): `http://localhost:3000/api/docs`
- Auth service: `http://localhost:3001/api/auth/docs`

Example auth endpoints (`/api/auth`): `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `POST /forgot-password`, `POST /reset-password`, `GET /google`.

Health checks (used by cloud platforms): `GET /api/health` (gateway) and `GET /api/<prefix>/health` for each service (e.g. `/api/auth/health`, `/api/ai/health`).

Kafka UI is available at `http://localhost:8080` for inspecting topics and messages.

## Event-Driven Communication

Domain events flow through Kafka. Topics are defined centrally in `@devflow/common` (`KafkaTopics`):

| Domain | Topics |
| --- | --- |
| Auth | `user.created`, `user.login`, `user.updated` |
| Project | `project.created`, `project.updated`, `project.deleted`, `member.added`, `member.removed` |
| Pipeline | `pipeline.created`, `pipeline.triggered`, `build.started`, `build.finished`, `build.step.updated` |
| Webhook | `pr.opened`, `pr.merged`, `push.received` |
| AI | `review.completed`, `anomaly.detected`, `summary.generated` |
| Notification | `notification.created` |

### Producers & Consumers

Producers publish via `KafkaProducerService.emit()`, which wraps the payload in a `KafkaEvent` envelope (`{ eventId, eventType, timestamp, source, data }`) serialized as JSON. Consumers bind topics with `@EventPattern` and receive events once the service attaches a Kafka microservice (`connectMicroservice` + `startAllMicroservices`).

| Service | Publishes | Consumes (`@EventPattern`) |
| --- | --- | --- |
| gateway (webhooks) | `pr.opened`, `push.received` | — |
| auth-service | `user.created`, `user.login`, `password.reset.requested` | — |
| project-service | `project.created/updated/deleted`, `member.added/removed` | — |
| pipeline-service | `pipeline.created`, `pipeline.triggered`, `build.started`, `build.finished` | — |
| ai-service | `anomaly.detected`, `review.completed` | `pr.opened`, `build.finished` |
| notification-service | — | `user.created`, `project.created`, `member.added`, `build.finished`, `anomaly.detected`, `password.reset.requested` |

The notification service turns each consumed event into a typed, user-facing notification (and emails password-reset links); the AI service reacts to `pr.opened` (auto code review) and `build.finished` (anomaly analysis).

## Deployment Topology

Local development runs infrastructure in Docker (via `docker-compose.yml`) while the NestJS services run on the host through Nx. Each service connects to its own logical database inside the shared Postgres instance.

```mermaid
flowchart TB
    Client([Client / Browser])

    subgraph Host["Host (Nx serve)"]
        GW[gateway :3000]
        AU[auth-service :3001]
        PR[project-service :3002]
        PI[pipeline-service :3003]
        AI[ai-service :3004]
        NO[notification-service :3005]
    end

    subgraph Docker["Docker Compose — devflow-network"]
        PG[("PostgreSQL 16 :5432<br/>devflow_auth · devflow_project<br/>devflow_pipeline · devflow_ai · devflow_notification")]
        RD[("Redis 7 :6379")]
        KA{{"Kafka 3.7 :9092 / :9094"}}
        KUI[Kafka UI :8080]
    end

    Client -->|HTTPS| GW
    GW --> AU & PR & PI & AI & NO

    AU --> PG
    PR --> PG
    PI --> PG
    AI --> PG
    NO --> PG

    NO --> RD
    AU & PR & PI & AI & NO <-->|events| KA
    KUI -.->|monitor| KA
```

> In production, each service and the infrastructure components would typically run as separate containers/pods with managed Postgres, Redis, and Kafka, and TLS terminated at the Gateway or an ingress layer.

## Deployment

The repository is prepared for cloud deployment (production Dockerfiles, health
checks, Kafka TLS/SASL, database migration tooling, environment templates). No
cloud resources are provisioned by the repo — you supply the infrastructure and
credentials.

- **Full guide:** [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — build images, env
  vars, Postgres/Kafka setup, deploy order, health checks.
- **Migrations:** [`docs/DATABASE_MIGRATIONS.md`](docs/DATABASE_MIGRATIONS.md) —
  per-service migration strategy (schema is managed by migrations in production;
  `synchronize` stays development-only).

### Container images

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

Each service exposes a liveness endpoint for platform health checks:
`/api/health` (gateway) and `/api/<prefix>/health` (e.g. `/api/auth/health`).

### Cloud configuration (env-gated)

All cloud behavior is opt-in via environment variables, so local development is
unaffected when they are unset:

| Area | Variables | Local default |
| --- | --- | --- |
| Database TLS | `DB_SSL`, `DB_SSL_STRICT` | off (plaintext) |
| Schema sync | `DB_SYNCHRONIZE` | dev-only (off in prod) |
| Kafka TLS/SASL | `KAFKA_SSL`, `KAFKA_SASL_MECHANISM`, `KAFKA_SASL_USERNAME`, `KAFKA_SASL_PASSWORD` | off (PLAINTEXT) |
| CORS | `CORS_ORIGIN` | reflect request origin |

> **Zero-cost note:** running all six services always-on plus managed Kafka and
> five Postgres databases is not reliably free on current free tiers. See
> `docs/DEPLOYMENT.md` for the trade-offs before choosing a provider.

## Development

```bash
# Build all projects
npm run build

# Build a single project
npm run build:gateway   # (also :auth, :project, :pipeline, :ai, :notification)

# Lint all projects
npm run lint

# Run all tests
npm run test

# Test a single project
npx nx test auth-service   # (also gateway, project-service, pipeline-service,
                           #  ai-service, notification-service, common, kafka, database)
```

### Testing

All 9 projects have a Jest test target. Tests are unit-level and do not require a running broker or database — Kafka consumers, producers, and the database module are verified against mocks:

- **auth-service** — auth flows (register, login, refresh, logout, password reset)
- **gateway** — proxy service resolution
- **project-service** — project & team management + emitted events
- **pipeline-service** — pipeline creation & trigger + emitted events
- **ai-service** — consumer handlers + `@EventPattern` envelope unwrapping
- **notification-service** — event → notification mapping + transport bindings
- **common** — shared response DTOs
- **kafka** — producer envelope wrapping & error propagation
- **database** — dynamic module wiring

Nx caches build, lint, and test results. If the project graph gets out of sync (e.g. after editing a `project.json` to add a target), reset it:

```bash
npx nx reset
```

TypeScript path aliases are configured in `tsconfig.base.json`:

- `@devflow/common`
- `@devflow/database`
- `@devflow/kafka`

## Roadmap

The platform is being built in phases:

- **Phase 1 (done)** — Core services, REST APIs, and shared libraries.
- **Phase 2 (done)** — Kafka transport wiring with `@EventPattern` consumers (notification-service, ai-service), producers across all services, and unit tests for all 9 projects.
- **Phase 3 (done)** — End-to-end event flow:
  - **Pipeline execution engine** — `pipeline-service` runs a triggered pipeline and emits `build.started` / `build.finished`.
  - **Webhook receiver** — the Gateway accepts Git provider webhooks (with optional HMAC-SHA256 signature verification) and emits `pr.opened` / `push.received`.
  - **OpenAI integration** — `ai-service` uses OpenAI for code review and log summaries when `OPENAI_API_KEY` is set, and falls back to deterministic mock output otherwise.
  - **Email delivery** — `notification-service` sends password-reset links via SMTP (nodemailer), degrading to logging when SMTP is not configured.

With Phase 3 the primary loop closes: a webhook or pipeline trigger produces events that AI analysis and notifications consume and act on.

### Production hardening (follow-ups)

- Password-reset links travel through a Kafka event; restrict retention on the `password.reset.requested` topic and prefer short-lived, single-use tokens.
- Encrypt project `git_token` at rest.
- Terminate TLS at the Gateway / ingress and run each service and its infrastructure as isolated containers.
- Replace the simulated pipeline runner with a real execution backend.

---

Licensed under the MIT License.
