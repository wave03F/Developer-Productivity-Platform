import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';

export enum ReviewSeverity {
  INFO = 'info',
  WARNING = 'warning',
  CRITICAL = 'critical',
}

@Entity('ai_reviews')
export class AiReview extends BaseEntity {
  @Column({ name: 'project_id' })
  @Index()
  projectId!: string;

  @Column({ name: 'pr_number' })
  prNumber!: string;

  @Column({ name: 'pr_url', nullable: true })
  prUrl!: string;

  @Column({ name: 'diff_content', type: 'text' })
  diffContent!: string;

  @Column({ name: 'review_result', type: 'text', nullable: true })
  reviewResult!: string;

  @Column({ type: 'enum', enum: ReviewSeverity, default: ReviewSeverity.INFO })
  severity!: ReviewSeverity;

  @Column({ type: 'jsonb', nullable: true })
  metadata!: Record<string, unknown>;
}
