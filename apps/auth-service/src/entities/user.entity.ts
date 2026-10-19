import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from '@devflow/common';
import { UserRole } from '@devflow/common';

@Entity('users')
export class User extends BaseEntity {
  @Column({ unique: true })
  @Index()
  email!: string;

  @Column({ default: '' })
  password!: string;

  @Column()
  name!: string;

  @Column({ nullable: true })
  avatar!: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.MEMBER })
  role!: UserRole;

  @Column({ name: 'google_id', nullable: true, unique: true })
  googleId!: string;

  @Column({ name: 'refresh_token', type: 'varchar', nullable: true })
  refreshToken!: string | null;

  @Column({ name: 'reset_password_token', type: 'varchar', nullable: true })
  resetPasswordToken!: string | null;

  @Column({ name: 'reset_password_expires', type: 'timestamptz', nullable: true })
  resetPasswordExpires!: Date | null;
}
