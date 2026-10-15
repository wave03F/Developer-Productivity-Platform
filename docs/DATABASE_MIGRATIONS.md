# Database Migration Strategy

DevFlow uses a **database-per-service** layout. Each service owns one PostgreSQL
database and its own set of TypeORM migrations:

| Service | Database (env) | DataSource | Migrations folder |
| --- | --- | --- | --- |
| auth-service | `POSTGRES_DB_AUTH` (`devflow_auth`) | `apps/auth-service/src/data-source.ts` | `apps/auth-service/src/migrations/` |
| project-service | `POSTGRES_DB_PROJECT` (`devflow_project`) | `apps/project-service/src/data-source.ts` | `apps/project-service/src/migrations/` |
| pipeline-service | `POSTGRES_DB_PIPELINE` (`devflow_pipeline`) | `apps/pipeline-service/src/data-source.ts` | `apps/pipeline-service/src/migrations/` |
| ai-service | `POSTGRES_DB_AI` (`devflow_ai`) | `apps/ai-service/src/data-source.ts` | `apps/ai-service/src/migrations/` |
| notification-service | `POSTGRES_DB_NOTIFICATION` (`devflow_notification`) | `apps/notification-service/src/data-source.ts` | `apps/notification-service/src/migrations/` |

> gateway has no database.

## Why this changed

Previously the schema was created by TypeORM `synchronize` in development.
`synchronize` is unsafe for production (it can drop/alter columns to match
entities). The deployment setup now:

- Keeps `synchronize` **on only in development** (unchanged local behavior).
- Forces `synchronize: false` in production. It can be controlled explicitly
  with `DB_SYNCHRONIZE=true|false`; leave it unset/false in the cloud.
- Never auto-runs migrations on boot (`migrationsRun: false`). Migrations are a
  **separate, explicit deployment step**.

No migrations are committed yet — none are invented by hand. You generate them
from the current entities (below), review the SQL, then run them.

## One-time: generate the initial migrations

Run against a database whose schema matches the current entities. The safest
source is your **local development database** (already schema-synced by running
the services once in dev).

```bash
# Ensure local infra is up and the dev schema exists
npm run docker:infra
npm run dev   # start once so dev synchronize creates the local schema, then stop

# Generate an initial migration per service (diffs entities vs. the DB)
npm run migration:generate:auth -- apps/auth-service/src/migrations/Init
npm run migration:generate:project -- apps/project-service/src/migrations/Init
npm run migration:generate:pipeline -- apps/pipeline-service/src/migrations/Init
npm run migration:generate:ai -- apps/ai-service/src/migrations/Init
npm run migration:generate:notification -- apps/notification-service/src/migrations/Init
```

Review every generated file before committing. Confirm it only **creates**
tables/indexes/enums and contains no unexpected `DROP`.

## Apply migrations (per environment)

Point the `POSTGRES_*` / `DB_SSL` env vars at the target database, then:

```bash
# Individually
npm run migration:run:auth
npm run migration:run:project
npm run migration:run:pipeline
npm run migration:run:ai
npm run migration:run:notification

# Or all five in sequence
npm run migration:run:all
```

Each run is transactional per migration and idempotent (TypeORM records applied
migrations in a `migrations` table). Re-running is safe.

To undo the most recent migration for a service:

```bash
npm run migration:revert:auth   # (or :project, :pipeline, :ai, :notification)
```

## Cloud notes

- Set `DB_SSL=true` for managed Postgres. Keep `DB_SSL_STRICT=false` unless your
  provider gives a verifiable CA chain.
- If the provider offers only **one** database per instance, this per-service
  layout needs either multiple instances or a move to schema-per-service. That
  change is **not** made here — see `docs/DEPLOYMENT.md` for the trade-off.
- Never run destructive operations (`DROP`, `TRUNCATE`, `schema:drop`) against a
  shared or production database without an explicit, reviewed migration.

## Safety rules

- Do not enable `synchronize` in production.
- Do not auto-run migrations from application code.
- Review generated SQL before applying.
- Back up the target database before applying migrations in production.
