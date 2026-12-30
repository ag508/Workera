import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Job } from './job.entity';

/** `listed`: in the feed or page a board reads by itself. `live`: the board confirmed it. */
export type PostingStatus = 'working' | 'listed' | 'live' | 'failed' | 'removed';

/** One job on one job board. */
@Entity('job_postings')
@Unique(['jobId', 'board'])
export class JobPosting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Job, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'jobId' })
  job: Job;

  @Column()
  jobId: string;

  @Column()
  board: string;

  @Column({ type: 'varchar' })
  status: PostingStatus;

  /** The posting's number at the board, needed to change or remove it. */
  @Column({ nullable: true })
  externalId: string;

  @Column({ nullable: true })
  url: string;

  /** What was sent last, so that only real changes are sent again. */
  @Column({ nullable: true })
  hash: string;

  @Column({ type: 'text', nullable: true })
  error: string;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  /** When to try again by itself; empty when a person has to act. */
  @Column({ type: 'timestamptz', nullable: true })
  retryAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
