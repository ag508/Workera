import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, IsNull, Repository } from 'typeorm';
import { ActivityFeedService } from '../activity-feed/activity-feed.service';
import { ApplicationsService } from '../applications/applications.service';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { Interview, InterviewStatus, InterviewType, User } from '../database/entities';
import { ActivityType } from '../database/entities/activity-feed.entity';
import { ApplicationStatus } from '../database/entities/application.entity';
import { WorkeraEmailService } from '../email/workera-email.service';
import { MeetingsService, VideoPlatform } from '../integrations/meetings.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { SchedulerService } from '../scheduler/scheduler.service';

export interface ScheduleInterview {
  applicationId: string;
  type: InterviewType;
  scheduledAt: Date;
  durationMinutes?: number;
  meetingLink?: string;
  videoPlatform?: VideoPlatform;
  location?: string;
  notes?: string;
  interviewerId?: string;
  timezone?: string;
}

const EARLY_STAGES = [
  ApplicationStatus.APPLIED,
  ApplicationStatus.SCREENING,
  ApplicationStatus.SHORTLISTED,
];
const UPCOMING = [
  InterviewStatus.SCHEDULED,
  InterviewStatus.CONFIRMED,
  InterviewStatus.RESCHEDULED,
];
const REMIND_BEFORE_MS = 24 * 3600000;
const KIND: Record<InterviewType, string> = {
  [InterviewType.PHONE]: 'Phone',
  [InterviewType.VIDEO]: 'Video',
  [InterviewType.IN_PERSON]: 'In person',
  [InterviewType.TECHNICAL]: 'Technical',
  [InterviewType.HR]: 'HR',
  [InterviewType.FINAL]: 'Final round',
};
const ENDED = [InterviewStatus.CANCELLED, InterviewStatus.COMPLETED];

@Injectable()
export class InterviewsService implements OnModuleInit {
  private readonly logger = new Logger(InterviewsService.name);

  constructor(
    @InjectRepository(Interview) private readonly interviews: Repository<Interview>,
    private readonly applications: ApplicationsService,
    private readonly meetings: MeetingsService,
    private readonly email: WorkeraEmailService,
    private readonly bell: InAppNotificationsService,
    private readonly activity: ActivityFeedService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.scheduler.every(10, 'Interview reminders', () => this.remindDue());
  }

  /** `warning` tells the recruiter when a video call still needs a link. */
  async schedule(
    data: ScheduleInterview,
    actor: AuthUser,
  ): Promise<{ interview: Interview; warning?: string }> {
    const { tenantId } = actor;
    this.requireFuture(data.scheduledAt);
    const application = await this.applications.get(data.applicationId, tenantId);
    if ([ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN].includes(application.status)) {
      throw new BadRequestException(`This application is ${application.status}`);
    }
    if (data.interviewerId) {
      const known = await this.interviews.manager.existsBy(User, {
        id: data.interviewerId,
        tenantId,
        isActive: true,
      });
      if (!known) throw new BadRequestException('The interviewer is not on your team');
    }

    const { id } = await this.interviews.save(
      this.interviews.create({
        applicationId: application.id,
        tenantId,
        title: `${application.job.title} interview`,
        type: data.type,
        scheduledAt: data.scheduledAt,
        durationMinutes: data.durationMinutes || 60,
        meetingLink: data.meetingLink,
        videoPlatform: data.videoPlatform,
        location: data.location,
        notes: data.notes,
        interviewerId: data.interviewerId,
        timezone: data.timezone,
        remindedAt: this.alreadyNear(data.scheduledAt),
      }),
    );
    if (EARLY_STAGES.includes(application.status)) {
      // The invitation below already tells the candidate.
      await this.applications.changeStatus(application.id, tenantId, ApplicationStatus.INTERVIEW, {
        actor,
        notifyCandidate: false,
      });
    }

    const interview = await this.require(id, tenantId);
    const problem = await this.meetings.arrange(interview);
    const lacksLink = interview.type === InterviewType.VIDEO && !interview.meetingLink && !interview.location;
    const warning = problem || (lacksLink ? 'This video interview has no meeting link yet. Add one before it starts.' : undefined);
    await this.sendInvitation(interview, actor);
    await this.tellInterviewer(interview, actor, 'You have an interview');
    await this.announce(interview, actor, ActivityType.INTERVIEW_SCHEDULED, 'was scheduled');
    await this.quietly(() =>
      this.bell.notifyInterviewScheduled(
        tenantId,
        this.candidateName(interview),
        application.job.title,
        interview.scheduledAt,
        id,
      ),
    );
    return { interview, warning };
  }

  getAllInterviews(tenantId: string): Promise<Interview[]> {
    return this.query(tenantId).orderBy('interview.scheduledAt', 'DESC').getMany();
  }

  getUpcomingInterviews(tenantId: string): Promise<Interview[]> {
    return this.query(tenantId)
      .andWhere('interview.status IN (:...statuses)', { statuses: UPCOMING })
      .andWhere('interview.scheduledAt > :now', { now: new Date() })
      .orderBy('interview.scheduledAt', 'ASC')
      .getMany();
  }

  getInterviewsByApplication(applicationId: string, tenantId: string): Promise<Interview[]> {
    return this.query(tenantId)
      .andWhere('interview.applicationId = :applicationId', { applicationId })
      .orderBy('interview.scheduledAt', 'ASC')
      .getMany();
  }

  async require(id: string, tenantId: string): Promise<Interview> {
    const interview = await this.query(tenantId).andWhere('interview.id = :id', { id }).getOne();
    if (!interview) throw new NotFoundException('Interview not found');
    return interview;
  }

  async updateStatus(id: string, status: InterviewStatus, actor: AuthUser): Promise<Interview> {
    const interview = await this.require(id, actor.tenantId);
    if (interview.status === status) return interview;
    await this.interviews.update(id, { status });
    interview.status = status;
    if (status === InterviewStatus.CANCELLED) {
      await this.meetings.cancel(interview);
      await this.quietly(async () =>
        this.email.sendInterviewCancelled(
          interview.application.candidate.email,
          {
            candidateName: interview.application.candidate.firstName || this.candidateName(interview),
            jobTitle: interview.application.job.title,
            companyName: await this.applications.companyName(interview.application.job),
            when: this.when(interview).join(' at '),
          },
          interview,
          actor,
        ),
      );
      await this.tellInterviewer(interview, actor, 'Interview cancelled');
      await this.announce(interview, actor, ActivityType.INTERVIEW_CANCELLED, 'was cancelled');
    } else if (status === InterviewStatus.COMPLETED) {
      await this.announce(interview, actor, ActivityType.INTERVIEW_COMPLETED, 'was completed');
    }
    return interview;
  }

  async reschedule(id: string, scheduledAt: Date, actor: AuthUser): Promise<Interview> {
    this.requireFuture(scheduledAt);
    const interview = await this.require(id, actor.tenantId);
    if (ENDED.includes(interview.status)) {
      throw new BadRequestException(`This interview is already ${interview.status}`);
    }
    await this.interviews.update(id, {
      scheduledAt,
      status: InterviewStatus.RESCHEDULED,
      remindedAt: this.alreadyNear(scheduledAt),
    });
    Object.assign(interview, { scheduledAt, status: InterviewStatus.RESCHEDULED });
    await this.meetings.update(interview);
    await this.sendInvitation(interview, actor, true);
    await this.tellInterviewer(interview, actor, 'Interview moved');
    await this.announce(interview, actor, ActivityType.INTERVIEW_SCHEDULED, 'was rescheduled');
    return interview;
  }

  async updateDetails(
    id: string,
    changes: Partial<Pick<Interview, 'meetingLink' | 'location' | 'notes'>>,
    actor: AuthUser,
  ): Promise<Interview> {
    const interview = await this.require(id, actor.tenantId);
    const before = `${interview.meetingLink}|${interview.location}`;
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined) (interview as any)[key] = value;
    }
    const { meetingLink, location, notes } = interview;
    await this.interviews.update(id, { meetingLink, location, notes });
    if (before !== `${meetingLink}|${location}` && !ENDED.includes(interview.status)) {
      await this.meetings.update(interview);
      await this.sendInvitation(interview, actor, true);
      await this.tellInterviewer(interview, actor, 'Interview changed');
    }
    return interview;
  }

  async submitFeedback(
    id: string,
    feedback: Interview['feedback'],
    actor: AuthUser,
  ): Promise<Interview> {
    const interview = await this.require(id, actor.tenantId);
    await this.interviews.update(id, { feedback, status: InterviewStatus.COMPLETED });
    Object.assign(interview, { feedback, status: InterviewStatus.COMPLETED });
    await this.announce(interview, actor, ActivityType.FEEDBACK_SUBMITTED, 'received feedback');
    return interview;
  }

  async sendReminder(id: string, tenantId: string): Promise<boolean> {
    const interview = await this.require(id, tenantId);
    if (ENDED.includes(interview.status) || interview.scheduledAt < new Date()) {
      throw new BadRequestException('Only an upcoming interview can have a reminder');
    }
    const { success } = await this.email.sendInterviewReminder(
      interview.application.candidate.email,
      await this.details(interview),
      { id, tenantId, scheduledAt: interview.scheduledAt },
      interview.interviewer && { tenantId, email: interview.interviewer.email },
    );
    if (success) await this.interviews.update(id, { remindedAt: new Date() });
    return success;
  }

  /** Reminds every candidate once, a day ahead. */
  async remindDue(): Promise<void> {
    const due = await this.interviews.find({
      select: { id: true, tenantId: true },
      where: {
        status: In(UPCOMING),
        remindedAt: IsNull(),
        scheduledAt: Between(new Date(), new Date(Date.now() + REMIND_BEFORE_MS)),
      },
      loadEagerRelations: false,
    });
    for (const { id, tenantId } of due) {
      // Another server may be doing the same.
      const { affected } = await this.interviews.update({ id, remindedAt: IsNull() }, { remindedAt: new Date() });
      if (affected) await this.quietly(() => this.sendReminder(id, tenantId));
    }
  }

  // ---- Helpers --------------------------------------------------------------------

  private query(tenantId: string) {
    return this.interviews
      .createQueryBuilder('interview')
      .innerJoinAndSelect('interview.application', 'application')
      .innerJoinAndSelect('application.job', 'job')
      .innerJoinAndSelect('application.candidate', 'candidate')
      .leftJoin('interview.interviewer', 'interviewer')
      .addSelect([
        'interviewer.id',
        'interviewer.firstName',
        'interviewer.lastName',
        'interviewer.email',
      ])
      .where('job.tenantId = :tenantId', { tenantId });
  }

  private requireFuture(date: Date) {
    if (date.getTime() <= Date.now()) {
      throw new BadRequestException('Choose a time in the future');
    }
  }

  private candidateName({ application: { candidate } }: Interview): string {
    return `${candidate.firstName} ${candidate.lastName}`.trim();
  }

  private alreadyNear(scheduledAt: Date): Date | null {
    return scheduledAt.getTime() - Date.now() < REMIND_BEFORE_MS ? new Date() : null;
  }

  private async details(interview: Interview) {
    const [interviewDate, interviewTime] = this.when(interview);
    const { interviewer } = interview;
    return {
      candidateName: interview.application.candidate.firstName || this.candidateName(interview),
      jobTitle: interview.application.job.title,
      companyName: await this.applications.companyName(interview.application.job),
      interviewDate,
      interviewTime,
      interviewType: KIND[interview.type] || interview.type,
      duration: interview.durationMinutes,
      interviewer: interviewer && `${interviewer.firstName || ''} ${interviewer.lastName || ''}`.trim(),
      meetingLink: interview.meetingLink,
      location: interview.location,
      // Interview notes are the team's own, so they are never sent.
    };
  }

  /** Date and time in the zone the interview was booked in. */
  private when({ scheduledAt, timezone }: Interview): [string, string] {
    const timeZone = timezone || 'UTC';
    return [
      scheduledAt.toLocaleDateString('en-US', { dateStyle: 'full', timeZone }),
      scheduledAt.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
        timeZoneName: 'short',
      }),
    ];
  }

  private sendInvitation(interview: Interview, actor: AuthUser, changed = false) {
    return this.quietly(async () => {
      const { success, error } = await this.email.sendInterviewScheduled(
        interview.application.candidate.email,
        { ...(await this.details(interview)), changed },
        interview,
        { tenantId: interview.tenantId, email: interview.interviewer?.email || actor.email },
      );
      if (!success) throw new Error(error);
    });
  }

  /** Whoever arranges their own interview knows about it already. */
  private async tellInterviewer(interview: Interview, actor: AuthUser, title: string) {
    const { interviewer, application, meetingLink, location } = interview;
    if (!interviewer?.email || interviewer.id === actor.userId) return;
    await this.quietly(() =>
      this.email.sendNotice(interviewer.email, {
        title: `${title}: ${this.candidateName(interview)}, ${application.job.title}`,
        body: [this.when(interview).join(' at '), meetingLink || location].filter(Boolean).join('. '),
        path: `/dashboard/applications/${application.id}`,
        action: 'Open application',
      }),
    );
  }

  private announce(interview: Interview, actor: AuthUser, type: ActivityType, what: string) {
    return this.quietly(() =>
      this.activity.logActivity({
        tenantId: actor.tenantId,
        activityType: type,
        actorId: actor.userId,
        actorEmail: actor.email,
        entityType: 'interview',
        entityId: interview.id,
        entityName: interview.application.job.title,
        description: `Interview with ${this.candidateName(interview)} ${what}`,
      }),
    );
  }

  /** The interview is already saved, so a failed message must not fail the request. */
  private async quietly(send: () => Promise<unknown>) {
    try {
      await send();
    } catch (error) {
      this.logger.error(`Interview notification failed: ${error.message}`);
    }
  }
}
