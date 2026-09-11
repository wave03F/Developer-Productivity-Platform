import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';

export enum AnomalyType {
  BUILD_DURATION = 'build_duration',
  FAILURE_RATE = 'failure_rate',
  RESOURCE_USAGE = 'resource_usage',
}

@Entity('ai_anomalies')
export class AiAnomaly extends BaseEntity {
  @Column({ name: 'project_id' })
  @Index()
  projectId!: string;

  @Column({ type: 'enum', enum: AnomalyType })
  type!: AnomalyType;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'float', name: 'confidence_score', default: 0 })
  confidenceScore!: number;

  @Column({ type: 'jsonb', nullable: true })
  details!: Record<string, unknown>;

  @Column({ name: 'resolved', default: false })
  resolved!: boolean;
}
