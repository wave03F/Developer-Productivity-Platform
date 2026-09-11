import { Entity, Column, ManyToOne, OneToMany, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';
import { Pipeline } from './pipeline.entity';
import { PipelineStep } from './pipeline-step.entity';

export enum PipelineRunStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export enum TriggerType {
  PUSH = 'push',
  PULL_REQUEST = 'pr',
  MANUAL = 'manual',
  SCHEDULE = 'schedule',
}

@Entity('pipeline_runs')
export class PipelineRun extends BaseEntity {
  @Column({ name: 'pipeline_id' })
  @Index()
  pipelineId!: string;

  @Column({ name: 'triggered_by', nullable: true })
  triggeredBy!: string;

  @Column({ type: 'enum', enum: PipelineRunStatus, default: PipelineRunStatus.QUEUED })
  status!: PipelineRunStatus;

  @Column({ name: 'trigger_type', type: 'enum', enum: TriggerType, default: TriggerType.MANUAL })
  triggerType!: TriggerType;

  @Column({ name: 'trigger_data', type: 'jsonb', nullable: true })
  triggerData!: Record<string, unknown>;

  @Column({ name: 'commit_sha', nullable: true })
  commitSha!: string;

  @Column({ nullable: true })
  branch!: string;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date;

  @Column({ name: 'duration_ms', nullable: true })
  durationMs!: number;

  @ManyToOne(() => Pipeline, (pipeline) => pipeline.runs)
  @JoinColumn({ name: 'pipeline_id' })
  pipeline!: Pipeline;

  @OneToMany(() => PipelineStep, (step) => step.run, { cascade: true })
  steps!: PipelineStep[];
}
