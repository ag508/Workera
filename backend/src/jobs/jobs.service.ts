import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ActivityFeedService } from '../activity-feed/activity-feed.service';
import { ActivityType, ApplicationForm, Job, JobStatus } from '../database/entities';
import { JobBoardsService } from '../job-boards/job-boards.service';
import { HeadcountService } from '../requisitions/headcount.service';
import { RecruitmentFormsService } from '../integrations/recruitment-forms.service';

export type JobWithCount = Job & { applicantCount: number };

@Injectable()
export class JobsService {
  constructor(
    @InjectRepository(Job)
    private jobRepository: Repository<Job>,
    private forms: RecruitmentFormsService,
    private activity: ActivityFeedService,
    private headcount: HeadcountService,
    private boards: JobBoardsService,
  ) {}

  createJob(tenantId: string, fields: Partial<Job>): Promise<Job> {
    return this.jobRepository.save(
      this.jobRepository.create({
        ...fields,
        description: fields.description || '',
        requirements: fields.requirements || [],
        skills: fields.skills || [],
        channels: [],
        status: JobStatus.DRAFT,
        tenantId,
      }),
    );
  }

  getAllJobs(tenantId: string): Promise<JobWithCount[]> {
    return this.jobRepository
      .createQueryBuilder('job')
      .where('job.tenantId = :tenantId', { tenantId })
      .loadRelationCountAndMap('job.applicantCount', 'job.applications')
      .orderBy('job.createdAt', 'DESC')
      .getMany() as Promise<JobWithCount[]>;
  }

  getJobById(id: string, tenantId: string): Promise<Job | null> {
    return this.jobRepository.findOne({ where: { id, tenantId } });
  }

  async requireJob(id: string, tenantId: string): Promise<Job> {
    const job = await this.getJobById(id, tenantId);
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  async updateJob(id: string, tenantId: string, updates: Partial<Job>): Promise<Job> {
    const job = await this.requireJob(id, tenantId);
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) (job as any)[key] = value;
    }
    const saved = await this.jobRepository.save(job);
    this.boards.jobChanged(id);
    return saved;
  }

  /** `channels` are the job boards it goes to; without them, the ones the company uses by default. */
  async postJob(
    id: string,
    tenantId: string,
    channels?: string[],
    userId?: string,
  ): Promise<Job> {
    const job = await this.requireJob(id, tenantId);
    job.status = JobStatus.POSTED;
    job.channels = channels ?? (await this.boards.automatic(tenantId));
    job.postedAt = job.postedAt || new Date();
    job.closedAt = null;
    await this.jobRepository.manager.transaction(async (manager) => {
      await this.headcount.jobPublished(manager, job, userId);
      await manager.save(job);
    });
    // A published job must always have somewhere to apply.
    await this.forms.ensureFormForJob(job);
    await this.log(ActivityType.JOB_POSTED, job, 'was published');
    this.boards.jobChanged(id);
    return this.requireJob(id, tenantId);
  }

  async closeJob(id: string, tenantId: string): Promise<Job> {
    const job = await this.requireJob(id, tenantId);
    job.status = JobStatus.CLOSED;
    job.closedAt = new Date();
    const saved = await this.jobRepository.save(job);
    await this.log(ActivityType.JOB_CLOSED, job, 'was closed');
    this.boards.jobChanged(id);
    return saved;
  }

  private async log(activityType: ActivityType, job: Job, what: string) {
    await this.activity.logActivity({
      tenantId: job.tenantId,
      activityType,
      entityType: 'job',
      entityId: job.id,
      entityName: job.title,
      description: `${job.title} ${what}`,
    });
  }

  /** A job with applicants is hiring history, so it can be closed but not deleted. */
  async deleteJob(id: string, tenantId: string): Promise<void> {
    const job = await this.requireJob(id, tenantId);
    const applicants = await this.jobRepository
      .createQueryBuilder('job')
      .innerJoin('job.applications', 'application')
      .where('job.id = :id', { id })
      .getCount();
    if (applicants > 0) {
      throw new ConflictException('This job has applicants. Close it instead of deleting it.');
    }
    // Afterwards nothing here would remember where it was posted.
    await this.boards.sync(id, true);
    await this.jobRepository.manager.transaction(async (manager) => {
      await manager.update(ApplicationForm, { jobId: id }, { jobId: null, isActive: false });
      await manager.remove(job);
    });
  }

  async duplicateJob(id: string, tenantId: string): Promise<Job> {
    const {
      id: _id,
      slug: _slug,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      postedAt: _postedAt,
      closedAt: _closedAt,
      requisitionId: _requisitionId,
      applicationFormId: _applicationFormId,
      viewCount: _viewCount,
      ...fields
    } = await this.requireJob(id, tenantId);
    return this.createJob(tenantId, { ...fields, title: `${fields.title} (Copy)` });
  }
}
