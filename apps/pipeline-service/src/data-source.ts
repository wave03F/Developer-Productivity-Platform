import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Pipeline } from './entities/pipeline.entity';
import { PipelineRun } from './entities/pipeline-run.entity';
import { PipelineStep } from './entities/pipeline-step.entity';

/**
 * Standalone TypeORM DataSource for the pipeline-service migration tooling,
 * targeting the `devflow_pipeline` database. See docs/DEPLOYMENT.md.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
  username: process.env.POSTGRES_USER || 'devflow',
  password: process.env.POSTGRES_PASSWORD || 'devflow_secret',
  database: process.env.POSTGRES_DB_PIPELINE || 'devflow_pipeline',
  entities: [Pipeline, PipelineRun, PipelineStep],
  migrations: ['apps/pipeline-service/src/migrations/*.ts'],
  synchronize: false,
  ssl:
    process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_STRICT === 'true' }
      : false,
});
