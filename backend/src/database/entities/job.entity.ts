import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { Tenant } from './tenant.entity';
import { Application } from './application.entity';

export enum JobStatus {
  DRAFT = 'draft',
  POSTED = 'posted',
  CLOSED = 'closed',
}

export enum EmploymentType {
  FULL_TIME = 'full_time',
  PART_TIME = 'part_time',
  CONTRACT = 'contract',
  INTERN = 'intern',
  TEMPORARY = 'temporary',
}

@Entity('jobs')
export class Job {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ nullable: true })
  company: string;

  @Column({
    type: 'simple-enum',
    enum: JobStatus,
    default: JobStatus.DRAFT,
  })
  status: JobStatus;

  @Column({ type: 'simple-json', nullable: true })
  channels: string[];

  @Column({ type: 'simple-json', nullable: true })
  requirements: string[];

  @Column({ type: 'simple-json', nullable: true })
  skills: string[];

  @Column({ nullable: true })
  location: string;

  @Column({ nullable: true })
  salary: string;

  @Column({ type: 'int', nullable: true })
  salaryMin: number;

  @Column({ type: 'int', nullable: true })
  salaryMax: number;

  @Column({ nullable: true, default: 'USD' })
  currency: string;

  @Column({ nullable: true })
  department: string;

  @Column({
    type: 'simple-enum',
    enum: EmploymentType,
    default: EmploymentType.FULL_TIME,
  })
  employmentType: EmploymentType;

  @Column({ type: 'int', nullable: true })
  experienceMinYears: number;

  @Column({ type: 'int', nullable: true })
  experienceMaxYears: number;

  @Column({ nullable: true })
  workModel: string;

  @Column({ nullable: true })
  @Index({ unique: true, where: '"slug" IS NOT NULL' })
  slug: string;

  @Column({ type: 'int', default: 0 })
  viewCount: number;

  @Column({ nullable: true })
  requisitionId: string;

  @Column({ nullable: true })
  applicationFormId: string;

  @Column({ nullable: true })
  postedAt: Date;

  @Column({ nullable: true })
  closedAt: Date;

  @ManyToOne(() => Tenant, (tenant) => tenant.jobs)
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @Column()
  tenantId: string;

  @OneToMany(() => Application, (application) => application.job)
  applications: Application[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
