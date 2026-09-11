import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';
import { PipelineRun } from './pipeline-run.entity';

export enum StepStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
  SKIPPED = 'skipped',
}

@Entity('pipeline_steps')
export class PipelineStep extends BaseEntity {
  @Column({ name: 'run_id' })
  @Index()
  runId!: string;

  @Column({ name: 'stage_name' })
  stageName!: string;

  @Column({ name: 'step_name' })
  stepName!: string;

  @Column({ type: 'enum', enum: StepStatus, default: StepStatus.PENDING })
  status!: StepStatus;

  @Column({ name: 'log_output', type: 'text', nullable: true })
  logOutput!: string;

  @Column({ name: 'duration_ms', nullable: true })
  durationMs!: number;

  @Column({ name: 'sort_order', default: 0 })
  sortOrder!: number;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date;

  @ManyToOne(() => PipelineRun, (run) => run.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'run_id' })
  run!: PipelineRun;
}
