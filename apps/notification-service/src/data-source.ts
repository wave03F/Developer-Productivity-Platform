import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Notification } from './entities/notification.entity';

/**
 * Standalone TypeORM DataSource for the notification-service migration tooling,
 * targeting the `devflow_notification` database. See docs/DEPLOYMENT.md.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
  username: process.env.POSTGRES_USER || 'devflow',
  password: process.env.POSTGRES_PASSWORD || 'devflow_secret',
  database: process.env.POSTGRES_DB_NOTIFICATION || 'devflow_notification',
  entities: [Notification],
  migrations: ['apps/notification-service/src/migrations/*.ts'],
  synchronize: false,
  ssl:
    process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_STRICT === 'true' }
      : false,
});
