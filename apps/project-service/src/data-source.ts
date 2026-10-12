import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Project } from './entities/project.entity';
import { TeamMember } from './entities/team-member.entity';

/**
 * Standalone TypeORM DataSource for the project-service migration tooling,
 * targeting the `devflow_project` database. See docs/DEPLOYMENT.md.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
  username: process.env.POSTGRES_USER || 'devflow',
  password: process.env.POSTGRES_PASSWORD || 'devflow_secret',
  database: process.env.POSTGRES_DB_PROJECT || 'devflow_project',
  entities: [Project, TeamMember],
  migrations: ['apps/project-service/src/migrations/*.ts'],
  synchronize: false,
  ssl:
    process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_STRICT === 'true' }
      : false,
});
