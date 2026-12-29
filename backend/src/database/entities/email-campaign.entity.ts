import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum CampaignStatus {
  DRAFT = 'draft',
  SCHEDULED = 'scheduled',
  SENDING = 'sending',
  SENT = 'sent',
  PAUSED = 'paused',
  CANCELLED = 'cancelled',
}

export interface RecipientCriteria {
  skills?: string[];
  location?: string;
  applicationStatus?: string[];
  jobIds?: string[];
  candidateIds?: string[];
}

@Entity('email_campaigns')
@Index(['tenantId', 'status'])
export class EmailCampaign {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  tenantId: string;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'simple-enum', enum: CampaignStatus, default: CampaignStatus.DRAFT })
  status: CampaignStatus;

  @Column()
  subject: string;

  @Column({ type: 'text' })
  textContent: string;

  @Column({ type: 'simple-json', nullable: true })
  recipientCriteria: RecipientCriteria;

  @Column({ type: 'timestamp', nullable: true })
  scheduledAt: Date;

  @Column({ type: 'int', default: 0 })
  totalRecipients: number;

  @Column({ type: 'int', default: 0 })
  sentCount: number;

  @Column({ type: 'int', default: 0 })
  failedCount: number;

  @Column({ nullable: true })
  createdBy: string;

  @Column({ type: 'timestamp', nullable: true })
  sentAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

export enum RecipientStatus {
  PENDING = 'pending',
  /** Claimed by a server. If it stops here we cannot know whether the email left. */
  SENDING = 'sending',
  SENT = 'sent',
  FAILED = 'failed',
}

/** The list is fixed when sending starts, so nobody is emailed twice or added midway. */
@Entity('campaign_recipients')
@Index(['campaignId', 'candidateId'], { unique: true })
@Index(['campaignId', 'status'])
export class CampaignRecipient {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  campaignId: string;

  @ManyToOne(() => EmailCampaign, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'campaignId' })
  campaign: EmailCampaign;

  @Column()
  candidateId: string;

  @Column()
  email: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({ type: 'simple-enum', enum: RecipientStatus, default: RecipientStatus.PENDING })
  status: RecipientStatus;

  @Column({ type: 'text', nullable: true })
  error: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
