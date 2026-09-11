import { Entity, Column, OneToMany, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';
import { PipelineRun } from './pipeline-run.entity';

@Entity('pipelines')
export class Pipeline extends BaseEntity {
  @Column()
  name!: string;

  @Column({ name: 'project_id' })
  @Index()
  projectId!: string;

  @Column({ name: 'yaml_config', type: 'text' })
  yamlConfig!: string;

  @Column({ default: true })
  active!: boolean;

  @Column({ type: 'jsonb', nullable: true, default: '{}' })
  settings!: Record<string, unknown>;

  @OneToMany(() => PipelineRun, (run) => run.pipeline)
  runs!: PipelineRun[];
}
