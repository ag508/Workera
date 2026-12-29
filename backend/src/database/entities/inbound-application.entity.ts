import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export type InboundStatus = 'working' | 'added' | 'duplicate' | 'review' | 'dismissed';

/**
 * An application that arrived from a job board. Personal details stay here only
 * while someone has to look at it; afterwards the row just prevents a repeat.
 */
@Entity('inbound_applications')
@Unique(['tenantId', 'externalId'])
export class InboundApplication {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  tenantId: string;

  @Column()
  board: string;

  @Column()
  externalId: string;

  @Column({ type: 'varchar' })
  status: InboundStatus;

  /** Why a person has to look at it. */
  @Column({ type: 'text', nullable: true })
  reason: string;

  @Column({ type: 'text', nullable: true })
  subject: string;

  @Column({ type: 'jsonb', nullable: true })
  person: { firstName?: string; lastName?: string; email?: string; phone?: string };

  @Column({ type: 'text', nullable: true })
  coverLetter: string;

  @Column({ type: 'uuid', nullable: true })
  jobId: string;

  @Column({ type: 'uuid', nullable: true })
  fileId: string;

  @Column({ type: 'uuid', nullable: true })
  applicationId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
