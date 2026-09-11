import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity, ProjectRole } from '@devflow/common';
import { Project } from './project.entity';

@Entity('team_members')
@Index(['projectId', 'userId'], { unique: true })
export class TeamMember extends BaseEntity {
  @Column({ name: 'project_id' })
  projectId!: string;

  @Column({ name: 'user_id' })
  @Index()
  userId!: string;

  @Column({ type: 'enum', enum: ProjectRole, default: ProjectRole.MEMBER })
  role!: ProjectRole;

  @Column({ name: 'joined_at', type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  joinedAt!: Date;

  @ManyToOne(() => Project, (project) => project.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;
}
