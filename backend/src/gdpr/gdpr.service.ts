import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, ILike, In, LessThan } from 'typeorm';
import {
  ActivityFeed,
  Application,
  CampaignRecipient,
  Candidate,
  CandidateUser,
  FormSubmission,
  Interview,
  Message,
  Notification,
  Otp,
  Resume,
  StoredFile,
} from '../database/entities';
import { InboundApplication } from '../database/entities/inbound-application.entity';
import { OutgoingEmail } from '../database/entities/outgoing-email.entity';
import { MeetingsService } from '../integrations/meetings.service';

const yearsAgo = (years: number) => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  return date;
};

/** The one place that knows every table holding data about a candidate. */
@Injectable()
export class GDPRService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly meetings: MeetingsService,
  ) {}

  // ---- Access (GDPR article 15) ---------------------------------------------------

  async exportCandidate(id: string, tenantId: string) {
    const { email } = await this.require(id, tenantId);
    return this.exportByEmail(email, tenantId);
  }

  async exportAccount(candidateUserId: string) {
    const account = await this.account(candidateUserId);
    const data = await this.exportByEmail(account.email, account.tenantId);
    // Recruiters' private notes and scores are theirs; the rest belongs to the person.
    return {
      ...data,
      applications: data.applications.map(({ notes: _n, matchScore: _m, aiAnalysis: _a, ...a }) => a),
    };
  }

  private async exportByEmail(email: string, tenantId: string) {
    const { manager } = this.dataSource;
    const candidate = await this.findCandidate(manager, email, tenantId);
    const account = await this.findAccount(manager, email, tenantId);
    const applications = candidate
      ? await manager.find(Application, { where: { candidateId: candidate.id }, relations: { job: true } })
      : [];
    const applicationIds = applications.map((a) => a.id);
    const [resumes, interviews, submissions, messages] = await Promise.all([
      candidate ? manager.findBy(Resume, { candidateId: candidate.id }) : [],
      manager.find(Interview, {
        where: { applicationId: In(applicationIds) },
        loadEagerRelations: false,
      }),
      manager.findBy(FormSubmission, [
        { applicationId: In(applicationIds) },
        ...(account ? [{ candidateUserId: account.id }] : []),
      ]),
      this.messages(manager, email, tenantId),
    ]);
    return {
      exportedAt: new Date(),
      candidate: candidate || null,
      account: account || null,
      resumes,
      applications: applications.map(({ job, ...application }) => ({
        ...application,
        jobTitle: job.title,
      })),
      answers: submissions.map(({ id, data, coverLetter, createdAt }) => ({
        id,
        data,
        coverLetter,
        createdAt,
      })),
      interviews: interviews.map(({ id, scheduledAt, status, location, meetingLink }) => ({
        id,
        scheduledAt,
        status,
        location,
        meetingLink,
      })),
      messages: messages.map(({ senderEmail, recipientEmail, subject, content, createdAt }) => ({
        from: senderEmail,
        to: recipientEmail,
        subject,
        content,
        createdAt,
      })),
    };
  }

  // ---- Erasure (GDPR article 17) -----------------------------------------------------

  /** Removes the person: profile, history, files, messages and portal account. */
  async eraseCandidate(id: string, tenantId: string): Promise<void> {
    const { email } = await this.require(id, tenantId);
    await this.run(email, tenantId, true);
  }

  async eraseAccount(candidateUserId: string): Promise<void> {
    const { email, tenantId } = await this.account(candidateUserId);
    await this.run(email, tenantId, true);
  }

  /** Recruiters tidying up their list: the person keeps their own portal account. */
  async removeFromCompany(candidate: Candidate): Promise<void> {
    await this.run(candidate.email, candidate.tenantId, false);
  }

  private async run(email: string, tenantId: string, withAccount: boolean) {
    const interviews = await this.dataSource.transaction((manager) =>
      this.erase(manager, email, tenantId, withAccount),
    );
    // Calendar entries outside Workera name the person as well.
    for (const interview of interviews) await this.meetings.cancel(interview);
  }

  private async erase(manager: EntityManager, email: string, tenantId: string, withAccount: boolean) {
    let interviews: Interview[] = [];
    const candidate = await this.findCandidate(manager, email, tenantId);
    const account = withAccount && (await this.findAccount(manager, email, tenantId));

    if (candidate) {
      const candidateId = candidate.id;
      const applicationIds = (await manager.findBy(Application, { candidateId })).map((a) => a.id);
      interviews = await manager.find(Interview, {
        where: { applicationId: In(applicationIds) },
        loadEagerRelations: false,
      });
      const interviewIds = interviews.map((i) => i.id);
      // Feed entries and notifications quote the person's name.
      const mentioned = [candidateId, ...applicationIds, ...interviewIds];
      await manager.delete(ActivityFeed, { tenantId, entityId: In(mentioned) });
      await manager
        .createQueryBuilder()
        .delete()
        .from(Notification)
        .where('"tenantId" = :tenantId', { tenantId })
        .andWhere(`COALESCE(link, '') || COALESCE(metadata, '') ~ :ids`, { ids: mentioned.join('|') })
        .execute();
      await manager.delete(Interview, { id: In(interviewIds) });
      await manager.delete(FormSubmission, { applicationId: In(applicationIds) });
      await manager.delete(Application, { candidateId });
      const files = (await manager.findBy(Resume, { candidateId }))
        .map((r) => r.fileUrl?.match(/^\/files\/([\w-]+)$/)?.[1])
        .filter(Boolean);
      await manager.delete(StoredFile, { id: In(files), tenantId });
      await manager.delete(Resume, { candidateId });
      await manager.delete(CampaignRecipient, { candidateId });
      await manager.delete(Candidate, { id: candidateId });
    }

    await manager.delete(OutgoingEmail, { tenantId, to: ILike(email.replace(/[\\%_]/g, '\\$&')) });

    // Applications from job boards that nobody has looked at yet.
    const waiting = await manager
      .createQueryBuilder(InboundApplication, 'inbound')
      .where('inbound.tenantId = :tenantId', { tenantId })
      .andWhere(`LOWER(inbound.person ->> 'email') = LOWER(:email)`, { email })
      .getMany();
    if (waiting.length) {
      await manager.delete(StoredFile, { id: In(waiting.map((w) => w.fileId).filter(Boolean)), tenantId });
      await manager.delete(InboundApplication, { id: In(waiting.map((w) => w.id)) });
    }

    const messageIds = (await this.messages(manager, email, tenantId)).map((m) => m.id);
    await manager
      .createQueryBuilder()
      .delete()
      .from(Notification)
      .where('"tenantId" = :tenantId', { tenantId })
      .andWhere(`link ~ :ids`, { ids: messageIds.join('|') || 'no-messages' })
      .execute();
    await manager.delete(Message, { parentId: In(messageIds) });
    await manager.delete(Message, { id: In(messageIds) });

    if (account) {
      await manager.delete(FormSubmission, { candidateUserId: account.id });
      await manager.delete(StoredFile, { candidateUserId: account.id });
      await manager.delete(CandidateUser, { id: account.id });
      await manager.createQueryBuilder().delete().from(Otp).where('LOWER(email) = LOWER(:email)', { email }).execute();
    }
    return interviews;
  }

  // ---- Retention -------------------------------------------------------------------------

  async retentionReport(tenantId: string) {
    const { manager } = this.dataSource;
    const olderThan = (years: number) => ({ tenantId, updatedAt: LessThan(yearsAgo(years)) });
    const [totalCandidates, olderThan2Years, olderThan5Years, candidates] = await Promise.all([
      manager.countBy(Candidate, { tenantId }),
      manager.countBy(Candidate, olderThan(2)),
      manager.countBy(Candidate, olderThan(5)),
      manager.find(Candidate, {
        select: { id: true, firstName: true, lastName: true, email: true, updatedAt: true },
        where: olderThan(2),
        order: { updatedAt: 'ASC' },
        take: 100,
      }),
    ]);
    return { totalCandidates, olderThan2Years, olderThan5Years, candidates };
  }

  // ---- Lookups --------------------------------------------------------------------------------

  private async require(id: string, tenantId: string): Promise<Candidate> {
    const candidate = await this.dataSource.manager.findOneBy(Candidate, { id, tenantId });
    if (!candidate) throw new NotFoundException('Candidate not found');
    return candidate;
  }

  private account(id: string): Promise<CandidateUser> {
    return this.dataSource.manager.findOneByOrFail(CandidateUser, { id });
  }

  private findCandidate(manager: EntityManager, email: string, tenantId: string) {
    return this.byEmail(manager, Candidate, email, tenantId);
  }

  private findAccount(manager: EntityManager, email: string, tenantId: string) {
    return this.byEmail(manager, CandidateUser, email, tenantId);
  }

  private byEmail<T extends Candidate | CandidateUser>(
    manager: EntityManager,
    entity: new () => T,
    email: string,
    tenantId: string,
  ): Promise<T | null> {
    return manager
      .createQueryBuilder(entity, 'person')
      .where('LOWER(person.email) = LOWER(:email)', { email })
      .andWhere('person.tenantId = :tenantId', { tenantId })
      .getOne();
  }

  private messages(manager: EntityManager, email: string, tenantId: string): Promise<Message[]> {
    return manager
      .createQueryBuilder(Message, 'message')
      .where('message.tenantId = :tenantId', { tenantId })
      .andWhere('LOWER(:email) IN (LOWER(message.senderEmail), LOWER(message.recipientEmail))', { email })
      .orderBy('message.createdAt', 'ASC')
      .getMany();
  }
}
