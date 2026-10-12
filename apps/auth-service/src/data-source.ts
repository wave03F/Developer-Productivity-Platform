import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { User } from './entities/user.entity';

/**
 * Standalone TypeORM DataSource for the auth-service — used only by the
 * TypeORM CLI to generate and run migrations against the `devflow_auth`
 * database. The running application configures its connection through
 * `@devflow/database` (DatabaseModule); this file mirrors those settings
 * for migration tooling.
 *
 * Usage (from repo root), see docs/DEPLOYMENT.md:
 *   npm run migration:generate:auth -- apps/auth-service/src/migrations/Init
 *   npm run migration:run:auth
 *
 * `synchronize` is always false here; schema changes flow through migrations.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
  username: process.env.POSTGRES_USER || 'devflow',
  password: process.env.POSTGRES_PASSWORD || 'devflow_secret',
  database: process.env.POSTGRES_DB_AUTH || 'devflow_auth',
  entities: [User],
  migrations: ['apps/auth-service/src/migrations/*.ts'],
  synchronize: false,
  ssl:
    process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_STRICT === 'true' }
      : false,
});
