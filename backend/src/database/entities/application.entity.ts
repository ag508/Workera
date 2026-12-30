import { numeric } from '../numeric.transformer';
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Job } from './job.entity';
import { Candidate } from './candidate.entity';

export enum ApplicationStatus {
  APPLIED = 'applied',
  SCREENING = 'screening',
  SHORTLISTED = 'shortlisted',
  INTERVIEW = 'interview',
  OFFER = 'offer',
  REJECTED = 'rejected',
  HIRED = 'hired',
  /** The candidate withdrew or declined the offer. */
  WITHDRAWN = 'withdrawn',
}

export interface Offer {
  compensation: string;
  startDate: string;
  responseDeadline: string;
  benefits?: string;
  sentAt: string;
  sentBy: string;
  response?: 'accepted' | 'declined';
  respondedAt?: string;
}

/** The stages in order. Rejected and withdrawn end an application at any of them. */
export const PIPELINE = [
  ApplicationStatus.APPLIED,
  ApplicationStatus.SCREENING,
  ApplicationStatus.SHORTLISTED,
  ApplicationStatus.INTERVIEW,
  ApplicationStatus.OFFER,
  ApplicationStatus.HIRED,
];

@Entity('applications')
export class Application {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Job, job => job.applications)
  @JoinColumn({ name: 'jobId' })
  job: Job;

  @Column()
  jobId: string;

  @ManyToOne(() => Candidate, candidate => candidate.applications)
  @JoinColumn({ name: 'candidateId' })
  candidate: Candidate;

  @Column()
  candidateId: string;

  @Column({
    type: 'simple-enum',
    enum: ApplicationStatus,
    default: ApplicationStatus.APPLIED
  })
  status: ApplicationStatus;

  /** Index in PIPELINE of the furthest stage reached. Rejection does not lower it. */
  @Column({ type: 'int', default: 0 })
  stageReached: number;

  @Column({ type: 'timestamp', nullable: true })
  hiredAt: Date;

  /** Where the application came from, such as `careers`, `portal`, `recruiter` or a tracked link. */
  @Column({ default: 'unknown' })
  source: string;

  @Column({ type: 'decimal', precision: 5, scale: 2, transformer: numeric, nullable: true })
  matchScore: number;

  @Column({ type: 'simple-json', nullable: true })
  aiAnalysis: {
    strengths?: string[];
    gaps?: string[];
    recommendation?: string;
    parsed?: boolean;
    experience?: number;
    skills?: any;
    [key: string]: any;
  };

  @Column({ type: 'simple-json', nullable: true })
  offer: Offer;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
