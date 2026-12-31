import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { ActivityFeedService } from '../activity-feed/activity-feed.service';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { AIResumeParserService, jobCriteria } from '../candidates/ai-resume-parser.service';
import { ActivityType } from '../database/entities/activity-feed.entity';
import { Application, ApplicationStatus, PIPELINE } from '../database/entities/application.entity';
import { CandidateUser } from '../database/entities/candidate-user.entity';
import { Candidate } from '../database/entities/candidate.entity';
import { FormSubmission, SubmissionStatus } from '../database/entities/form-submission.entity';
import { Interview, InterviewStatus } from '../database/entities/interview.entity';
import { Job, JobStatus } from '../database/entities/job.entity';
import { Resume } from '../database/entities/resume.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { EmailService } from '../email/email.service';
import { FilesService, ResumeUploadDto } from '../files/files.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { HeadcountService } from '../requisitions/headcount.service';
import { ListApplicationsDto, SendOfferDto } from './applications.dto';
import { ResumeIntakeService } from './resume-intake.service';
import { PRODUCT } from '../common/brand';

export interface ApplyInput {
  job: Job;
  person: { email: string; firstName: string; lastName: string; phone?: string; location?: string };
  answers: Record<string, any>;
  formId?: string;
  coverLetter?: string;
  resume?: ResumeUploadDto;
  candidateUserId?: string;
  source?: string;
}

const OPEN_INTERVIEW = [
  InterviewStatus.SCHEDULED,
  InterviewStatus.CONFIRMED,
  InterviewStatus.RESCHEDULED,
];

const SUBMISSION_STATUS: Record<ApplicationStatus, SubmissionStatus> = {
  [ApplicationStatus.APPLIED]: SubmissionStatus.SUBMITTED,
  [ApplicationStatus.SCREENING]: SubmissionStatus.UNDER_REVIEW,
  [ApplicationStatus.SHORTLISTED]: SubmissionStatus.SHORTLISTED,
  [ApplicationStatus.INTERVIEW]: SubmissionStatus.INTERVIEW_SCHEDULED,
  [ApplicationStatus.OFFER]: SubmissionStatus.OFFER,
  [ApplicationStatus.HIRED]: SubmissionStatus.ACCEPTED,
  [ApplicationStatus.REJECTED]: SubmissionStatus.REJECTED,
  [ApplicationStatus.WITHDRAWN]: SubmissionStatus.DECLINED,
};

/** What a new stage means to the candidate. */
const NEWS: Record<ApplicationStatus, { status: string; message: string }> = {
  [ApplicationStatus.APPLIED]: { status: 'Received', message: 'Your application is back at the start of the process.' },
  [ApplicationStatus.SCREENING]: { status: 'In review', message: 'Someone is now reading your application.' },
  [ApplicationStatus.SHORTLISTED]: { status: 'Shortlisted', message: 'Good news: you are on the shortlist.' },
  [ApplicationStatus.INTERVIEW]: { status: 'Interview', message: 'Good news: the team would like to interview you. The time follows separately.' },
  [ApplicationStatus.OFFER]: { status: 'Offer', message: 'Good news: the team is preparing an offer for you.' },
  [ApplicationStatus.HIRED]: { status: 'Hired', message: 'Welcome to the team! You will hear about the next steps soon.' },
  [ApplicationStatus.REJECTED]: { status: 'Not selected', message: 'Thank you for your time and interest. The team decided to go on with other applicants this time.' },
  [ApplicationStatus.WITHDRAWN]: { status: 'Withdrawn', message: 'Your application is withdrawn.' },
};

const longDate = (value: string | Date) =>
  new Date(value).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });

/**
 * The only place that creates applications or changes their stage, whichever
 * route the request came from, so records, emails and notifications stay in step.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    @InjectRepository(Application) private readonly applications: Repository<Application>,
    private readonly dataSource: DataSource,
    private readonly files: FilesService,
    private readonly intake: ResumeIntakeService,
    private readonly parser: AIResumeParserService,
    private readonly email: EmailService,
    private readonly bell: InAppNotificationsService,
    private readonly activity: ActivityFeedService,
    private readonly headcount: HeadcountService,
  ) {}

  // ---- Applying -----------------------------------------------------------------

  async submit(input: ApplyInput): Promise<Application> {
    const { job, person } = input;
    if (job.status !== JobStatus.POSTED) {
      throw new BadRequestException('This job is no longer accepting applications');
    }
    const file = input.resume && (await this.files.readResume(input.resume));

    const { application, candidate, resume } = await this.dataSource.transaction(async (manager) => {
      // Locking the job makes "already applied?" safe against double submits.
      await manager
        .createQueryBuilder(Job, 'job')
        .setLock('pessimistic_write')
        .where('job.id = :id', { id: job.id })
        .getOne();

      const candidate =
        (await this.findCandidate(person.email, job.tenantId)) ||
        (await manager.save(
          manager.create(Candidate, {
            ...person,
            email: person.email.toLowerCase(),
            skills: [],
            tenantId: job.tenantId,
          }),
        ));
      if (await manager.existsBy(Application, { jobId: job.id, candidateId: candidate.id })) {
        throw new ConflictException('You have already applied for this position');
      }

      const resume = file && (await this.intake.attach(manager, candidate, file, input.candidateUserId));
      const application = await manager.save(
        manager.create(Application, {
          jobId: job.id,
          candidateId: candidate.id,
          source: input.source || (input.candidateUserId ? 'portal' : 'careers'),
        }),
      );
      await manager.save(
        manager.create(FormSubmission, {
          formId: input.formId,
          applicationId: application.id,
          candidateUserId: input.candidateUserId,
          data: input.answers,
          coverLetter: input.coverLetter,
          resumeUrl: resume?.fileUrl,
          tenantId: job.tenantId,
        }),
      );
      await this.headcount.applicationReceived(manager, job);
      return { application, candidate, resume };
    });

    const name = `${candidate.firstName} ${candidate.lastName}`.trim();
    await this.tell('new application', async () => {
      await this.bell.notifyNewApplication(job.tenantId, name, job.title, application.id);
      await this.logActivity(ActivityType.APPLICATION_CREATED, job.tenantId, application.id, {
        entityName: job.title,
        description: `${name} applied for ${job.title}`,
      });
      await this.email.sendApplicationSubmitted(candidate.email, {
        candidateName: candidate.firstName || name,
        jobTitle: job.title,
        companyName: await this.companyName(job),
        submittedDate: longDate(new Date()),
        trackingUrl: await this.portalUrl(job),
      }, job.tenantId);
    });

    if (resume?.rawText) {
      // Reading a resume with AI can take a while; the applicant should not wait for it.
      void this.score(application.id, resume, job).catch((error) =>
        this.logger.error(`Could not score application ${application.id}: ${error.message}`),
      );
    }
    return application;
  }

  /** A recruiter adding a known candidate to a job. */
  async add(tenantId: string, candidateId: string, jobId: string, actor: AuthUser) {
    const manager = this.dataSource.manager;
    const candidate = await manager.findOneBy(Candidate, { id: candidateId, tenantId });
    if (!candidate) throw new NotFoundException('Candidate not found');
    const job = await manager.findOneBy(Job, { id: jobId, tenantId });
    if (!job) throw new NotFoundException('Job not found');
    if (await this.applications.existsBy({ jobId, candidateId })) {
      throw new ConflictException('This candidate is already on this job');
    }
    const application = await this.applications.save(
      this.applications.create({ jobId, candidateId, source: 'recruiter' }),
    );
    await this.headcount.applicationReceived(manager, job);
    const name = `${candidate.firstName} ${candidate.lastName}`.trim();
    await this.tell('added application', () =>
      this.logActivity(ActivityType.APPLICATION_CREATED, tenantId, application.id, {
        entityName: job.title,
        description: `${name} was added to ${job.title}`,
        actor,
      }),
    );
    const resume = await manager.findOne(Resume, {
      where: { candidateId },
      order: { createdAt: 'DESC' },
    });
    if (resume?.rawText) await this.score(application.id, resume, job);
    return this.get(application.id, tenantId);
  }

  private async score(applicationId: string, resume: Resume, job: Job) {
    const parsed = await this.intake.parse(resume);
    const criteria = jobCriteria(job);
    // With nothing to compare against, a number would be made up.
    if (!criteria.skills.length && !criteria.minExperience) return;
    const match = await this.parser.calculateJobMatchScore(parsed, criteria);
    await this.applications.update(applicationId, {
      matchScore: match.score,
      aiAnalysis: {
        parsed: true,
        experience: parsed.totalYearsOfExperience,
        strengths: match.matchedSkills,
        gaps: match.missingSkills,
        recommendation: match.recommendations[0],
        breakdown: match.breakdown,
      } as any,
    });
  }

  // ---- Reading ------------------------------------------------------------------

  async list(tenantId: string, filters: ListApplicationsDto) {
    const { page = 1, limit = 100 } = filters;
    const query = this.applications
      .createQueryBuilder('application')
      .innerJoinAndSelect('application.job', 'job')
      .innerJoinAndSelect('application.candidate', 'candidate')
      .where('job.tenantId = :tenantId', { tenantId });
    if (filters.jobId) query.andWhere('job.id = :jobId', filters);
    if (filters.candidateId) query.andWhere('candidate.id = :candidateId', filters);
    if (filters.status) query.andWhere('application.status = :status', filters);
    if (filters.source) query.andWhere('application.source = :source', filters);
    if (filters.search) {
      query.andWhere(
        `(candidate.firstName || ' ' || candidate.lastName || ' ' || candidate.email) ILIKE :search`,
        { search: `%${filters.search}%` },
      );
    }
    if (filters.sort === 'match') query.orderBy('application.matchScore', 'DESC', 'NULLS LAST');
    const [data, total] = await query
      .addOrderBy('application.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { data, total, page, limit };
  }

  async get(id: string, tenantId: string) {
    const application = await this.require(id, tenantId);
    const manager = this.dataSource.manager;
    const [resumes, interviews, submission] = await Promise.all([
      manager.find(Resume, {
        where: { candidateId: application.candidateId },
        order: { createdAt: 'DESC' },
      }),
      manager
        .createQueryBuilder(Interview, 'interview')
        .leftJoin('interview.interviewer', 'interviewer')
        .addSelect(['interviewer.id', 'interviewer.firstName', 'interviewer.lastName', 'interviewer.email'])
        .where('interview.applicationId = :id', { id })
        .orderBy('interview.scheduledAt', 'ASC')
        .getMany(),
      manager.findOneBy(FormSubmission, { applicationId: id }),
    ]);
    application.candidate.resumes = resumes;
    return {
      ...application,
      interviews,
      answers: submission?.data ?? null,
      coverLetter: submission?.coverLetter ?? null,
    };
  }

  private async require(id: string, tenantId: string): Promise<Application> {
    const application = await this.applications.findOne({
      where: { id, job: { tenantId } },
      relations: { job: true, candidate: true },
    });
    if (!application) throw new NotFoundException('Application not found');
    return application;
  }

  // ---- Stages -------------------------------------------------------------------

  async changeStatus(
    id: string,
    tenantId: string,
    status: ApplicationStatus,
    options: { actor?: AuthUser; notifyCandidate?: boolean } = {},
  ): Promise<Application> {
    const application = await this.require(id, tenantId);
    const { candidate, job, status: previous } = application;
    if (previous === status) return application;
    if (previous === ApplicationStatus.WITHDRAWN) {
      throw new BadRequestException('The candidate withdrew this application');
    }

    await this.dataSource.transaction(async (manager) => {
      if (status === ApplicationStatus.HIRED) {
        await this.headcount.hired(manager, job.requisitionId, 1, options.actor?.userId);
      } else if (previous === ApplicationStatus.HIRED) {
        await this.headcount.hired(manager, job.requisitionId, -1, options.actor?.userId);
      }
      await manager.update(Application, id, { status, ...this.progress(application, status) });
      await manager.update(FormSubmission, { applicationId: id }, { status: SUBMISSION_STATUS[status] });
      if (status === ApplicationStatus.REJECTED || status === ApplicationStatus.WITHDRAWN) {
        await manager.update(
          Interview,
          { applicationId: id, status: In(OPEN_INTERVIEW) },
          { status: InterviewStatus.CANCELLED },
        );
      }
    });
    application.status = status;

    const name = `${candidate.firstName} ${candidate.lastName}`.trim();
    await this.tell('stage change', async () => {
      await this.logActivity(ActivityType.APPLICATION_STATUS_CHANGED, tenantId, id, {
        entityName: job.title,
        description: `${name} moved from ${previous} to ${status} for ${job.title}`,
        actor: options.actor,
        metadata: { oldValue: previous, newValue: status },
      });
      if (options.notifyCandidate !== false) {
        await this.email.sendApplicationStatusUpdate(candidate.email, {
          candidateName: candidate.firstName || name,
          jobTitle: job.title,
          companyName: await this.companyName(job),
          ...NEWS[status],
          step: PIPELINE.indexOf(status) + 1 || undefined,
          trackingUrl: await this.portalUrl(job),
        }, tenantId);
      }
    });
    return application;
  }

  private progress({ status: previous, stageReached, hiredAt }: Application, status: ApplicationStatus) {
    const wasHired = previous === ApplicationStatus.HIRED;
    const stage = PIPELINE.indexOf(status);
    return {
      // Moving back to an earlier stage corrects a mistake; ending an application keeps its history.
      stageReached: stage >= 0 ? stage : wasHired ? PIPELINE.indexOf(ApplicationStatus.OFFER) : stageReached,
      hiredAt: status === ApplicationStatus.HIRED ? new Date() : wasHired ? null : hiredAt,
    };
  }

  async changeStatuses(ids: string[], tenantId: string, status: ApplicationStatus, actor: AuthUser) {
    const errors: string[] = [];
    for (const id of ids) {
      try {
        await this.changeStatus(id, tenantId, status, { actor });
      } catch (error) {
        errors.push(`${id}: ${error.message}`);
      }
    }
    return { updated: ids.length - errors.length, failed: errors.length, errors };
  }

  async setNotes(id: string, tenantId: string, notes: string): Promise<Application> {
    const application = await this.require(id, tenantId);
    await this.applications.update(id, { notes });
    return { ...application, notes };
  }

  // ---- Offers -------------------------------------------------------------------

  async sendOffer(id: string, tenantId: string, dto: SendOfferDto, actor: AuthUser) {
    const { candidate, job, offer, status } = await this.require(id, tenantId);
    if (offer?.response === 'accepted') {
      throw new BadRequestException('The candidate already accepted an offer');
    }
    if (status === ApplicationStatus.REJECTED || status === ApplicationStatus.WITHDRAWN) {
      throw new BadRequestException(`This application is ${status}`);
    }
    await this.changeStatus(id, tenantId, ApplicationStatus.OFFER, { actor, notifyCandidate: false });
    await this.applications.update(id, {
      offer: { ...dto, sentAt: new Date().toISOString(), sentBy: actor.email },
    });
    await this.tell('offer', async () => {
      await this.email.sendOfferLetter(candidate.email, {
        candidateName: candidate.firstName || candidate.lastName,
        jobTitle: job.title,
        companyName: await this.companyName(job),
        startDate: longDate(dto.startDate),
        compensation: dto.compensation,
        employmentType: (job.employmentType || '').replace(/[_-]/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        location: job.location,
        benefits: dto.benefits,
        responseDeadline: longDate(dto.responseDeadline),
        offerUrl: await this.portalUrl(job),
      }, actor);
    });
    return this.get(id, tenantId);
  }

  // ---- The candidate's own view -------------------------------------------------

  /** Everything filed under the candidate's verified email, without internal notes or scores. */
  async listForCandidate(candidateUserId: string) {
    const applications = await this.ownedBy(candidateUserId);
    return applications.map((a) => ({
      id: a.id,
      status: a.status,
      appliedAt: a.createdAt,
      updatedAt: a.updatedAt,
      offer: a.offer && {
        compensation: a.offer.compensation,
        startDate: a.offer.startDate,
        responseDeadline: a.offer.responseDeadline,
        benefits: a.offer.benefits,
        response: a.offer.response,
      },
      job: {
        id: a.job.id,
        title: a.job.title,
        company: a.job.company,
        location: a.job.location,
        employmentType: a.job.employmentType,
        workModel: a.job.workModel,
        status: a.job.status,
      },
    }));
  }

  async withdraw(candidateUserId: string, id: string): Promise<void> {
    const application = await this.owned(candidateUserId, id);
    const closed = [ApplicationStatus.HIRED, ApplicationStatus.REJECTED];
    if (closed.includes(application.status)) {
      throw new BadRequestException(`An application that is ${application.status} cannot be withdrawn`);
    }
    await this.changeStatus(id, application.job.tenantId, ApplicationStatus.WITHDRAWN, {
      notifyCandidate: false,
    });
    await this.tellTeam(application, 'Application withdrawn', 'withdrew their application for');
  }

  async respondToOffer(candidateUserId: string, id: string, accept: boolean): Promise<void> {
    const application = await this.owned(candidateUserId, id);
    const { offer, status, job } = application;
    if (status !== ApplicationStatus.OFFER || !offer || offer.response) {
      throw new BadRequestException('There is no open offer on this application');
    }
    if (new Date(offer.responseDeadline).getTime() + 86400000 < Date.now()) {
      throw new BadRequestException('The deadline for this offer has passed');
    }
    // The stage goes first: it is refused when the opening was filled meanwhile.
    await this.changeStatus(
      id,
      job.tenantId,
      accept ? ApplicationStatus.HIRED : ApplicationStatus.WITHDRAWN,
      { notifyCandidate: false },
    );
    await this.applications.update(id, {
      offer: {
        ...offer,
        response: accept ? 'accepted' : 'declined',
        respondedAt: new Date().toISOString(),
      },
    });
    await this.tellTeam(
      application,
      accept ? 'Offer accepted' : 'Offer declined',
      `${accept ? 'accepted' : 'declined'} the offer for`,
    );
    if (offer.sentBy) {
      const { firstName, lastName } = application.candidate;
      await this.tell('answer to the offer', () =>
        this.email.sendNotice(offer.sentBy, {
          title: `${accept ? 'Offer accepted' : 'Offer declined'}: ${firstName} ${lastName}`,
          body: `${firstName} ${lastName} ${accept ? 'accepted' : 'declined'} the offer for ${job.title}.`,
          path: `/dashboard/applications/${id}`,
          action: 'Open application',
        }),
      );
    }
  }

  private async ownedBy(candidateUserId: string): Promise<Application[]> {
    const account = await this.dataSource.manager.findOneByOrFail(CandidateUser, {
      id: candidateUserId,
    });
    return this.applications
      .createQueryBuilder('application')
      .innerJoinAndSelect('application.job', 'job')
      .innerJoinAndSelect('application.candidate', 'candidate')
      .where('job.tenantId = :tenantId', { tenantId: account.tenantId })
      .andWhere('LOWER(candidate.email) = :email', { email: account.email.toLowerCase() })
      .orderBy('application.createdAt', 'DESC')
      .getMany();
  }

  private async owned(candidateUserId: string, id: string): Promise<Application> {
    const application = (await this.ownedBy(candidateUserId)).find((a) => a.id === id);
    if (!application) throw new NotFoundException('Application not found');
    return application;
  }

  // ---- Helpers ------------------------------------------------------------------

  findCandidate(email: string, tenantId: string): Promise<Candidate | null> {
    return this.dataSource.manager
      .createQueryBuilder(Candidate, 'candidate')
      .where('LOWER(candidate.email) = :email', { email: email.trim().toLowerCase() })
      .andWhere('candidate.tenantId = :tenantId', { tenantId })
      .getOne();
  }

  async companyName(job: Pick<Job, 'company' | 'tenantId'>): Promise<string> {
    if (job.company) return job.company;
    const tenant = await this.dataSource.manager.findOneBy(Tenant, { id: job.tenantId });
    return tenant?.name || PRODUCT;
  }

  /** The candidate's applications at this company; asks to sign in first when needed. */
  private async portalUrl({ tenantId }: Job): Promise<string> {
    const tenant = await this.dataSource.manager.findOneBy(Tenant, { id: tenantId });
    const base = process.env.FRONTEND_URL || 'http://localhost:3000';
    return `${base}/portal/applications?company=${encodeURIComponent(tenant?.domain || '')}`;
  }

  private tellTeam({ id, candidate, job }: Application, title: string, did: string) {
    return this.tell(title, () =>
      this.bell.notifyApplicationEvent(
        job.tenantId,
        title,
        `${candidate.firstName} ${candidate.lastName} ${did} ${job.title}.`,
        id,
      ),
    );
  }

  private logActivity(
    activityType: ActivityType,
    tenantId: string,
    entityId: string,
    details: { entityName: string; description: string; actor?: AuthUser; metadata?: any },
  ) {
    const { actor, ...rest } = details;
    return this.activity.logActivity({
      ...rest,
      tenantId,
      activityType,
      entityType: 'application',
      entityId,
      actorId: actor?.userId,
      actorEmail: actor?.email,
    });
  }

  /** The record is already saved, so a failed notification must not fail the request. */
  private async tell(what: string, send: () => Promise<unknown>) {
    try {
      await send();
    } catch (error) {
      this.logger.error(`Could not announce ${what}: ${error.message}`);
    }
  }
}
