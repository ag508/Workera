import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { Resume } from './resume.entity';
import { Application } from './application.entity';
import { Tenant } from './tenant.entity';

@Entity('candidates')
export class Candidate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  email: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  location: string;

  @Column({ type: 'simple-json', nullable: true })
  skills: string[];

  @Column({ type: 'simple-json', nullable: true })
  tags: string[];

  /** Details a recruiter edits by hand; parsed ones stay on each resume. */
  @Column({ type: 'simple-json', nullable: true })
  profile: {
    summary?: string;
    experience?: any[];
    education?: any[];
    certifications?: string[];
    projects?: any[];
  };

  /** Set by the unsubscribe link in campaign emails. */
  @Column({ default: false })
  emailOptOut: boolean;

  @Column({ nullable: true })
  linkedin: string;

  @Column({ nullable: true })
  github: string;

  @Column({ nullable: true })
  portfolio: string;

  @Column({ nullable: true, select: false })
  password: string;

  @OneToMany(() => Resume, resume => resume.candidate)
  resumes: Resume[];

  @OneToMany(() => Application, application => application.candidate)
  applications: Application[];

  @ManyToOne(() => Tenant)
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @Column()
  tenantId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
