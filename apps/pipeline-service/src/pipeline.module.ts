import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@devflow/database';
import { KafkaModule } from '@devflow/kafka';
import { HealthController } from '@devflow/common';
import { Pipeline } from './entities/pipeline.entity';
import { PipelineRun } from './entities/pipeline-run.entity';
import { PipelineStep } from './entities/pipeline-step.entity';
import { PipelineController } from './controllers/pipeline.controller';
import { PipelineRunController } from './controllers/pipeline-run.controller';
import { PipelineService } from './services/pipeline.service';
import { PipelineRunService } from './services/pipeline-run.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule.forRoot({
      database: 'devflow_pipeline',
      entities: [Pipeline, PipelineRun, PipelineStep],
    }),
    TypeOrmModule.forFeature([Pipeline, PipelineRun, PipelineStep]),
    KafkaModule.forRoot(),
  ],
  controllers: [PipelineController, PipelineRunController, HealthController],
  providers: [PipelineService, PipelineRunService],
})
export class PipelineModule {}
