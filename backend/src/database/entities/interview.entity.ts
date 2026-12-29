import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Application } from './application.entity';
import { User } from './user.entity';

export enum InterviewStatus {
  SCHEDULED = 'scheduled',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  RESCHEDULED = 'rescheduled',
}

export enum InterviewType {
  PHONE = 'phone',
  VIDEO = 'video',
  IN_PERSON = 'in-person',
  TECHNICAL = 'technical',
  HR = 'hr',
  FINAL = 'final',
}

@Entity('interviews')
export class Interview {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  googleEventId: string;

  @Column({ nullable: true })
  tenantId: string;

  @Column({ nullable: true })
  title: string;

  @Column({ nullable: true })
  applicationId: string;

  @ManyToOne(() => Application, { eager: true })
  @JoinColumn({ name: 'applicationId' })
  application: Application;

  @Column({ type: 'simple-enum', enum: InterviewType })
  type: InterviewType;

  @Column({ type: 'simple-enum', enum: InterviewStatus, default: InterviewStatus.SCHEDULED })
  status: InterviewStatus;

  @Column({ type: 'timestamp' })
  scheduledAt: Date;

  /** IANA zone the interview was booked in, used when writing to the candidate. */
  @Column({ nullable: true })
  timezone: string;

  @Column({ type: 'int', default: 60 })
  durationMinutes: number;

  @Column({ nullable: true })
  meetingLink: string;

  @Column({ nullable: true })
  videoPlatform: string; // 'zoom' | 'teams' | 'webex' | 'google_meet' | 'in_person'

  @Column({ nullable: true })
  videoMeetingId: string;

  @Column({ type: 'simple-json', nullable: true })
  videoMetadata: Record<string, any>;

  @Column({ nullable: true })
  location: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ nullable: true })
  interviewerId: string;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'interviewerId' })
  interviewer: User;

  /** Set when the candidate was reminded, or booked so late that the invitation is the reminder. */
  @Column({ type: 'timestamptz', nullable: true })
  remindedAt: Date;

  @Column({ type: 'simple-json', nullable: true })
  feedback: {
    rating?: number;
    strengths?: string[];
    concerns?: string[];
    recommendation?: string;
    comments?: string;
  };

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
