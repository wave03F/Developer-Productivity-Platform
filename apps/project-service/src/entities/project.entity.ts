import { Entity, Column, OneToMany, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';
import { TeamMember } from './team-member.entity';

@Entity('projects')
export class Project extends BaseEntity {
  @Column()
  @Index()
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ name: 'git_url', nullable: true })
  gitUrl!: string;

  @Column({ name: 'git_provider', nullable: true })
  gitProvider!: string; // 'github' | 'gitlab'

  @Column({ name: 'git_token', nullable: true })
  gitToken!: string; // Encrypted at rest (AES-256-GCM) via CryptoService

  @Column({ type: 'jsonb', nullable: true, default: '{}' })
  settings!: Record<string, unknown>;

  @Column({ name: 'owner_id' })
  @Index()
  ownerId!: string;

  @Column({ default: true })
  active!: boolean;

  @OneToMany(() => TeamMember, (member) => member.project, { cascade: true })
  members!: TeamMember[];
}
