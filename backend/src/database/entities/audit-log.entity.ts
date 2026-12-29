import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export enum AuditAction {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  READ = 'read',
  LOGIN = 'login',
  LOGOUT = 'logout',
  EXPORT = 'export',
  IMPORT = 'import',
}

@Entity('audit_logs')
@Index(['tenantId', 'createdAt'])
@Index(['entityType', 'entityId'])
@Index(['userId'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  tenantId: string;

  @Column({ nullable: true })
  userId: string;

  @Column({ nullable: true })
  userEmail: string;

  @Column({ type: 'simple-enum', enum: AuditAction })
  action: AuditAction;

  /** First part of the route, such as `jobs`. The default is for entries from before this format. */
  @Column({ default: 'record' })
  entityType: string;

  @Column()
  entityId: string;

  @Column({ type: 'simple-json', nullable: true })
  metadata: {
    ipAddress?: string;
    userAgent?: string;
    /** Names of the submitted fields. */
    changes?: string[];
  };

  @Column({ type: 'text', nullable: true })
  description: string;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ default: false })
  isSensitive: boolean;
}
