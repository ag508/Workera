import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import {
  ActivityFeed,
  ActivityType,
  Application,
  ApplicationStatus,
  Candidate,
  CandidateUser,
  EmailCampaign,
  Interview,
  InterviewStatus,
  InterviewType,
  Job,
  JobStatus,
  Message,
  PIPELINE,
  Resume,
  Tenant,
  User,
} from '../database/entities';
import {
  ApprovalDecision,
  ApproverRole,
  BusinessUnit,
  CostCenter,
  Department,
  JobGrade,
  Location,
  RequisitionPriority,
  RequisitionType,
} from '../database/entities/requisitions';
import { CompanySize, OnboardingStep, UserRole } from '../database/entities/user.entity';
import { createOrganizationDefaults } from '../organization/organization.defaults';
import { RequisitionsService } from '../requisitions/requisitions.service';
import {
  CITIES,
  FIRST_NAMES,
  JOBS,
  LAST_NAMES,
  OTHER_SKILLS,
  OUTCOMES,
  SOURCES,
  TEAM,
} from './demo-data';
import { PRODUCT } from '../common/brand';

const TENANT_ID = '11111111-1111-1111-1111-111111111111';
const HOUR = 3600000;
const DAY = 24 * HOUR;
const ago = (days: number) => new Date(Date.now() - days * DAY);
/** A weekday `days` from now, at the given hour. */
const at = (days: number, hour: number) => {
  const date = new Date(Date.now() + days * DAY);
  if (date.getDay() % 6 === 0) date.setDate(date.getDate() + (date.getDay() ? 2 : 1));
  date.setHours(hour, 0, 0, 0);
  return date;
};
const isoDay = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

type Team = Record<string, User>;

/** A company with believable history, so every screen has something to show. */
@Injectable()
export class DemoService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly requisitions: RequisitionsService,
  ) {}

  async onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'development' || process.env.AUTO_SEED === 'true') await this.seed();
  }

  async seed() {
    if (await this.dataSource.manager.existsBy(Tenant, { id: TENANT_ID })) {
      return { success: true, message: 'Already seeded' };
    }
    const team = await this.dataSource.transaction(async (manager) => {
      const team = await this.company(manager);
      const jobs = await this.jobs(manager);
      const applications = await this.applicants(manager, jobs);
      await this.interviews(manager, applications, team);
      await this.portalAccount(manager, jobs[0], team);
      await this.messages(manager, applications, team);
      await this.activity(manager, applications, team);
      await manager.save(
        manager.create(EmailCampaign, {
          tenantId: TENANT_ID,
          name: 'Engineering open evening',
          subject: 'Meet our engineers, {{firstName}}?',
          textContent:
            'Hi {{firstName}},\n\nWe are hosting an open evening for engineers next month. You can meet the team and see what we work on.\n\nReply to this email and we will save you a place.\n\n{{companyName}}',
          recipientCriteria: { skills: ['React', 'Node.js'] },
          createdBy: team.sarah.id,
        }),
      );
      return team;
    });
    await this.requests(team);
    this.logger.log(`Demo company ready. Sign in as ${team.admin.email}, or as candidate demo@workeon.example`);
    return { success: true, message: 'Seeded successfully' };
  }

  // ---- Company ----------------------------------------------------------------------

  private async company(manager: EntityManager): Promise<Team> {
    await manager.save(
      manager.create(Tenant, {
        id: TENANT_ID,
        name: `${PRODUCT} Demo`,
        domain: 'demo',
        settings: { brandName: `${PRODUCT} Demo`, brandTagline: 'Work that matters, with people who care' },
      }),
    );
    const env = process.env;
    const onboarded = {
      tenantId: TENANT_ID,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      onboardingStep: OnboardingStep.COMPLETED,
      onboardingCompleted: true,
      onboardingCompletedAt: new Date(),
      companyName: `${PRODUCT} Demo`,
      companySize: CompanySize.MEDIUM,
      industry: 'Technology',
    };
    const team: Team = {
      admin: await manager.save(
        manager.create(User, {
          ...onboarded,
          email: env.DEMO_ADMIN_EMAIL || 'admin@workeon.example',
          password: await bcrypt.hash(env.DEMO_ADMIN_PASSWORD || 'admin123', 10),
          firstName: env.DEMO_ADMIN_FIRST_NAME || 'Demo',
          lastName: env.DEMO_ADMIN_LAST_NAME || 'Admin',
          role: UserRole.ADMIN,
          approvalRoles: [ApproverRole.EXECUTIVE],
          jobTitle: 'Head of People',
        }),
      ),
    };
    for (const { key, role, ...person } of TEAM) {
      // No password: these are colleagues to look at, not accounts to sign in with.
      team[key] = await manager.save(
        manager.create(User, {
          ...onboarded,
          ...person,
          approvalRoles: 'approvalRoles' in person ? ([...person.approvalRoles] as ApproverRole[]) : [],
          role: role as UserRole,
          email: `${key}@example.com`,
        }),
      );
    }
    await createOrganizationDefaults(manager, TENANT_ID, `${PRODUCT} Demo`, team.admin.id);
    return team;
  }

  private jobs(manager: EntityManager): Promise<Job[]> {
    return manager.save(
      JOBS.map((job, i) =>
        manager.create(Job, {
          ...job,
          tenantId: TENANT_ID,
          company: `${PRODUCT} Demo`,
          channels: job.status === JobStatus.POSTED ? ['linkedin', 'indeed'].slice(0, 1 + (i % 2)) : [],
          viewCount: job.status === JobStatus.POSTED ? 340 - i * 45 : 0,
          createdAt: ago(80 - i * 6),
          postedAt: job.status === JobStatus.POSTED ? ago(78 - i * 6) : null,
        }),
      ),
    );
  }

  // ---- Candidates ----------------------------------------------------------------------

  private async applicants(manager: EntityManager, jobs: Job[]): Promise<Application[]> {
    const open = jobs.filter((j) => j.status === JobStatus.POSTED);
    const applications: Application[] = [];
    for (let i = 0; i < 52; i++) {
      const job = open[(i * 3 + Math.floor(i / 7)) % open.length];
      const firstName = FIRST_NAMES[i % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(i * 7 + 3) % LAST_NAMES.length];
      const known = 1 + ((i * 5) % job.skills.length);
      const skills = [...job.skills.slice(0, known), OTHER_SKILLS[i % OTHER_SKILLS.length]];
      const years = 2 + ((i * 3) % 9);
      const appliedAt = ago(1 + ((i * 11) % 68) + (i % 5) / 6);
      const candidate = await manager.save(
        manager.create(Candidate, {
          tenantId: TENANT_ID,
          email: `${firstName}.${lastName}${i}@example.com`.toLowerCase(),
          firstName,
          lastName,
          phone: `+1 555 01${String(i).padStart(2, '0')}`,
          location: CITIES[i % CITIES.length],
          skills,
          createdAt: appliedAt,
        }),
      );
      await manager.save(
        manager.create(Resume, {
          candidateId: candidate.id,
          rawText: `${firstName} ${lastName}\n${candidate.location}\n\n${years} years of experience.\n\nSkills\n${skills.join(', ')}`,
          skills,
          isParsed: true,
          createdAt: appliedAt,
        }),
      );
      applications.push(await this.application(manager, job, candidate, i, known, years, appliedAt));
    }
    return applications;
  }

  private async application(
    manager: EntityManager,
    job: Job,
    candidate: Candidate,
    i: number,
    known: number,
    years: number,
    createdAt: Date,
  ): Promise<Application> {
    const outcome = OUTCOMES[i % OUTCOMES.length];
    const rejected = outcome.endsWith('!');
    const stage = outcome.replace('!', '') as ApplicationStatus;
    const hiredAt = stage === ApplicationStatus.HIRED
      ? new Date(Math.min(Date.now(), createdAt.getTime() + (12 + (i % 14)) * DAY))
      : null;
    const missing = job.skills.slice(known);
    const enough = years >= job.experienceMinYears;
    const application = await manager.save(
      manager.create(Application, {
        jobId: job.id,
        candidateId: candidate.id,
        status: rejected ? ApplicationStatus.REJECTED : stage,
        stageReached: PIPELINE.indexOf(stage),
        hiredAt,
        source: SOURCES[i % SOURCES.length],
        matchScore: Math.round((known / job.skills.length) * 70 + (enough ? 30 : 15)),
        aiAnalysis: {
          strengths: job.skills.slice(0, known),
          gaps: missing,
          recommendation: missing.length ? `Ask about ${missing[0]}` : 'Covers every listed skill',
        },
        offer:
          stage === ApplicationStatus.OFFER || hiredAt
            ? {
                compensation: `$${(job.salaryMin + 10000).toLocaleString('en-US')} per year`,
                startDate: isoDay(40),
                responseDeadline: isoDay(hiredAt ? -1 : 6),
                sentAt: (hiredAt || ago(1)).toISOString(),
                sentBy: 'Sarah Jenkins',
                ...(hiredAt && { response: 'accepted' as const, respondedAt: hiredAt.toISOString() }),
              }
            : null,
        createdAt,
      }),
    );
    return Object.assign(application, { job, candidate });
  }

  private async interviews(manager: EntityManager, applications: Application[], team: Team) {
    const interviewed = applications.filter((a) => a.stageReached >= PIPELINE.indexOf(ApplicationStatus.INTERVIEW));
    const waiting = interviewed.filter((a) => a.status === ApplicationStatus.INTERVIEW);
    const types = [InterviewType.VIDEO, InterviewType.TECHNICAL, InterviewType.PHONE, InterviewType.HR];
    const rows = interviewed.map((application, i) => {
      const upcoming = waiting.indexOf(application);
      const past = upcoming < 0;
      return manager.create(Interview, {
        tenantId: TENANT_ID,
        applicationId: application.id,
        title: `${application.job.title} interview`,
        type: types[i % types.length],
        status: past
          ? InterviewStatus.COMPLETED
          : upcoming % 2
            ? InterviewStatus.CONFIRMED
            : InterviewStatus.SCHEDULED,
        scheduledAt: past
          ? new Date(Math.min(Date.now() - DAY, application.createdAt.getTime() + 8 * DAY))
          : at(1 + upcoming, 9 + (upcoming % 6)),
        timezone: 'America/New_York',
        durationMinutes: i % 2 ? 45 : 60,
        interviewerId: i % 2 ? team.mike.id : team.elena.id,
        meetingLink: past ? null : 'https://meet.example.com/interview',
        feedback: past
          ? {
              rating: 3 + (i % 3),
              strengths: application.aiAnalysis.strengths,
              recommendation: application.status === ApplicationStatus.REJECTED ? 'no' : 'yes',
              comments: 'Clear answers with good examples from recent work.',
            }
          : null,
      });
    });
    await manager.save(rows);
  }

  /** The candidate side: an account with an application that has moved along. */
  private async portalAccount(manager: EntityManager, job: Job, team: Team) {
    const person = {
      tenantId: TENANT_ID,
      email: 'demo@workeon.example',
      firstName: 'John',
      lastName: 'Doe',
      phone: '+1 555 0100',
      location: 'San Francisco, CA',
      skills: ['React', 'TypeScript', 'Next.js', 'Node.js', 'GraphQL'],
    };
    await manager.save(
      manager.create(CandidateUser, {
        ...person,
        passwordHash: await bcrypt.hash('demo123', 10),
        headline: 'Frontend engineer who enjoys the details',
        currentTitle: 'Frontend Engineer',
        yearsOfExperience: '6',
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
        onboardingCompleted: true,
        onboardingCompletedAt: new Date(),
      }),
    );
    const candidate = await manager.save(manager.create(Candidate, { ...person, createdAt: ago(9) }));
    await manager.save(
      manager.create(Resume, {
        candidateId: candidate.id,
        rawText: 'John Doe\nSan Francisco, CA\n\n6 years of experience.\n\nSkills\nReact, TypeScript, Next.js, Node.js, GraphQL',
        skills: person.skills,
        isParsed: true,
        createdAt: ago(9),
      }),
    );
    const application = await manager.save(
      manager.create(Application, {
        jobId: job.id,
        candidateId: candidate.id,
        status: ApplicationStatus.INTERVIEW,
        stageReached: PIPELINE.indexOf(ApplicationStatus.INTERVIEW),
        source: 'portal',
        matchScore: 83,
        aiAnalysis: { strengths: ['React', 'TypeScript', 'Next.js'], gaps: ['CSS'], recommendation: 'Ask about CSS' },
        createdAt: ago(9),
      }),
    );
    await manager.save(
      manager.create(Interview, {
        tenantId: TENANT_ID,
        applicationId: application.id,
        title: `${job.title} interview`,
        type: InterviewType.VIDEO,
        scheduledAt: at(3, 14),
        timezone: 'America/Los_Angeles',
        interviewerId: team.mike.id,
        meetingLink: 'https://meet.example.com/interview',
      }),
    );
    await manager.save(
      manager.create(Message, {
        tenantId: TENANT_ID,
        senderName: 'Sarah Jenkins',
        senderEmail: team.sarah.email,
        recipientName: 'John Doe',
        recipientEmail: person.email,
        candidateId: candidate.id,
        jobTitle: job.title,
        subject: 'Your interview for Senior Frontend Engineer',
        content:
          'Hi John,\n\nMike is looking forward to meeting you. Expect a conversation about something you built recently, no puzzles.\n\nSarah',
        preview: 'Mike is looking forward to meeting you.',
        createdAt: ago(1),
      }),
    );
  }

  private async messages(manager: EntityManager, applications: Application[], team: Team) {
    const texts = [
      ['A question about the role', 'Hello,\n\nIs the team open to four days a week? I would love to know before the interview.\n\nThank you'],
      ['Updated portfolio', 'Hi,\n\nI added two recent projects to my portfolio. They show the kind of work your posting describes.'],
      ['Running late with the exercise', 'Hello,\n\nI need one more day for the exercise. Would Thursday still work for you?'],
      ['Thank you', 'Hi,\n\nThank you for the good conversation yesterday. I am even more interested now.'],
    ];
    await manager.save(
      texts.map(([subject, content], i) => {
        const { candidate, job } = applications[i * 6 + 3];
        return manager.create(Message, {
          tenantId: TENANT_ID,
          senderName: `${candidate.firstName} ${candidate.lastName}`,
          senderEmail: candidate.email,
          recipientName: 'Demo Admin',
          recipientEmail: team.admin.email,
          candidateId: candidate.id,
          jobTitle: job.title,
          subject,
          content,
          preview: content.split('\n\n')[1],
          unread: i < 2,
          createdAt: ago(i * 1.3 + 0.1),
          updatedAt: ago(i * 1.3 + 0.1),
        });
      }),
    );
  }

  private async activity(manager: EntityManager, applications: Application[], team: Team) {
    const recent = [...applications]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 14);
    await manager.save(
      recent.map(({ id, candidate, job, createdAt }) =>
        manager.create(ActivityFeed, {
          tenantId: TENANT_ID,
          activityType: ActivityType.APPLICATION_CREATED,
          entityType: 'application',
          entityId: id,
          entityName: `${candidate.firstName} ${candidate.lastName}`,
          description: `${candidate.firstName} ${candidate.lastName} applied for ${job.title}`,
          createdAt,
        }),
      ),
    );
    const actor = { actorId: team.sarah.id, actorName: 'Sarah Jenkins', actorEmail: team.sarah.email };
    const moved = applications.filter((a) => a.status === ApplicationStatus.INTERVIEW).slice(0, 4);
    await manager.save(
      moved.map(({ id, candidate }, i) =>
        manager.create(ActivityFeed, {
          ...actor,
          tenantId: TENANT_ID,
          activityType: ActivityType.APPLICATION_STATUS_CHANGED,
          entityType: 'application',
          entityId: id,
          entityName: `${candidate.firstName} ${candidate.lastName}`,
          description: `${candidate.firstName} ${candidate.lastName} moved to interview`,
          createdAt: ago(0.2 + i * 0.9),
        }),
      ),
    );
  }

  // ---- Requisitions ------------------------------------------------------------------------

  /** Goes through the real workflow, so budgets, approvals and history add up. */
  private async requests(team: Team) {
    const { manager } = this.dataSource;
    const tenantId = TENANT_ID;
    const unit = await manager.findOneByOrFail(BusinessUnit, { tenantId });
    await manager.update(BusinessUnit, unit.id, { hrbpUserId: team.priya.id });
    const add = <T>(entity: new () => T, fields: object) =>
      manager.save(manager.create(entity as any, { tenantId, ...fields } as any)) as Promise<any>;

    const engineering = await add(Department, { code: 'ENG', name: 'Engineering', businessUnitId: unit.id, headUserId: team.elena.id });
    const design = await add(Department, { code: 'DES', name: 'Design', businessUnitId: unit.id, headUserId: team.admin.id });
    const remote = await add(Location, { code: 'REM', name: 'Remote', country: 'United States', isRemoteAvailable: true });
    const newYork = await add(Location, { code: 'NYC', name: 'New York', city: 'New York', state: 'NY', country: 'United States', isHeadquarters: true });
    const grade = (code: string, name: string, level: number, salaryMin: number, salaryMax: number) =>
      add(JobGrade, { code, name, level, salaryMin, salaryMax, salaryMid: (salaryMin + salaryMax) / 2 });
    const mid = await grade('L3', 'Professional', 3, 90000, 150000);
    const senior = await grade('L5', 'Senior', 5, 130000, 210000);
    await grade('L7', 'Director', 7, 190000, 300000);
    const fiscalYear = new Date().getFullYear();
    const engineeringBudget = await add(CostCenter, { code: 'ENG-01', name: 'Engineering hiring', budgetAmount: 1800000, departmentId: engineering.id, fiscalYear });
    const designBudget = await add(CostCenter, { code: 'DES-01', name: 'Design hiring', budgetAmount: 450000, departmentId: design.id, fiscalYear });

    const as = (user: User): AuthUser => ({
      userId: user.id,
      email: user.email,
      tenantId,
      type: 'user',
      roles: [user.role],
    });
    const create = (over: object) =>
      this.requisitions.create(as(team.mike), {
        departmentId: engineering.id,
        locationId: remote.id,
        jobGradeId: senior.id,
        costCenterId: engineeringBudget.id,
        hiringManagerId: team.mike.id,
        recruiterId: team.sarah.id,
        targetStartDate: isoDay(45),
        requisitionType: RequisitionType.REPLACEMENT,
        replacementEmployeeName: 'A former colleague',
        ...over,
      } as any);
    const approve = (id: string, user: User) =>
      this.requisitions.decide(id, as(user), { decision: ApprovalDecision.APPROVE, comments: 'Agreed.' });

    // Approved and ready to post.
    const approved = await create({ jobTitle: 'Staff Backend Engineer', salaryMin: 140000, salaryMax: 155000, skills: ['Node.js', 'PostgreSQL'], jobDescription: 'Lead the design of our core services.' });
    await this.requisitions.submit(approved.id, as(team.mike));
    await approve(approved.id, team.priya);
    await approve(approved.id, team.elena);

    // Waiting for the demo admin, who heads Design.
    const forAdmin = await create({ jobTitle: 'UX Researcher', departmentId: design.id, costCenterId: designBudget.id, jobGradeId: mid.id, locationId: newYork.id, salaryMin: 95000, salaryMax: 110000, priority: RequisitionPriority.HIGH, skills: ['User Research', 'Interviews'] });
    await this.requisitions.submit(forAdmin.id, as(team.mike));
    await approve(forAdmin.id, team.priya);

    // Waiting for HR.
    const waiting = await create({ jobTitle: 'Site Reliability Engineer', salaryMin: 140000, salaryMax: 150000, requisitionType: RequisitionType.NEW_HEADCOUNT, replacementEmployeeName: undefined, headcount: 2, justification: 'On-call is carried by three people today and two of them are close to their limit. Two more engineers let every team rotate fairly and cover holidays.', skills: ['Kubernetes', 'Terraform'] });
    await this.requisitions.submit(waiting.id, as(team.mike));

    // Still being written.
    await create({ jobTitle: 'Mobile Engineer', salaryMin: 135000, salaryMax: 150000 });
  }
}
