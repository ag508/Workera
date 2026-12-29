import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { DataSource, In, LessThan, LessThanOrEqual, SelectQueryBuilder } from 'typeorm';
import { ActivityFeedService } from '../activity-feed/activity-feed.service';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { ActivityType } from '../database/entities/activity-feed.entity';
import { Candidate } from '../database/entities/candidate.entity';
import {
  CampaignRecipient,
  CampaignStatus,
  EmailCampaign,
  RecipientCriteria,
  RecipientStatus,
} from '../database/entities/email-campaign.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { WorkeraEmailService } from '../email/workera-email.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { CreateCampaignDto } from './campaigns.dto';

const PAUSE_BETWEEN_EMAILS_MS = process.env.NODE_ENV === 'test' ? 0 : 100;
const STUCK_AFTER_MS = 10 * 60000;
const { DRAFT, SCHEDULED, SENDING, SENT, PAUSED, CANCELLED } = CampaignStatus;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

@Injectable()
export class CampaignsService implements OnModuleInit {
  private readonly logger = new Logger(CampaignsService.name);
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly email: WorkeraEmailService,
    private readonly activity: ActivityFeedService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.scheduler.every(1, 'Campaigns', () => this.tick());
  }

  private get campaigns() {
    return this.dataSource.getRepository(EmailCampaign);
  }

  private get recipients() {
    return this.dataSource.getRepository(CampaignRecipient);
  }

  // ---- Editing --------------------------------------------------------------------

  list(tenantId: string): Promise<EmailCampaign[]> {
    return this.campaigns.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async get(id: string, tenantId: string): Promise<EmailCampaign> {
    const campaign = await this.campaigns.findOneBy({ id, tenantId });
    if (!campaign) throw new NotFoundException('Campaign not found');
    return campaign;
  }

  create(user: AuthUser, dto: CreateCampaignDto): Promise<EmailCampaign> {
    return this.campaigns.save(
      this.campaigns.create({ ...dto, tenantId: user.tenantId, createdBy: user.userId }),
    );
  }

  async update(id: string, tenantId: string, dto: Partial<CreateCampaignDto>) {
    await this.get(id, tenantId);
    const changes = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
    if (Object.keys(changes).length) {
      await this.move(id, [DRAFT, SCHEDULED], changes, 'edited');
    }
    return this.get(id, tenantId);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const { status } = await this.get(id, tenantId);
    if (status === SENDING) throw new BadRequestException('Pause the campaign before deleting it');
    await this.campaigns.delete({ id, tenantId });
  }

  // ---- Recipients --------------------------------------------------------------------

  async audience(tenantId: string, criteria: RecipientCriteria) {
    const [sample, total] = await this.matching(tenantId, criteria)
      .orderBy('candidate.createdAt', 'DESC')
      .take(10)
      .getManyAndCount();
    return {
      total,
      sample: sample.map(({ id, firstName, lastName, email }) => ({ id, firstName, lastName, email })),
    };
  }

  /** The people actually emailed, with the outcome for each. */
  async recipientList(id: string, tenantId: string): Promise<CampaignRecipient[]> {
    await this.get(id, tenantId);
    return this.recipients.find({ where: { campaignId: id }, order: { email: 'ASC' } });
  }

  private matching(tenantId: string, criteria: RecipientCriteria): SelectQueryBuilder<Candidate> {
    const query = this.dataSource
      .createQueryBuilder(Candidate, 'candidate')
      .where('candidate.tenantId = :tenantId', { tenantId })
      .andWhere('candidate.emailOptOut = false');
    const { skills, location, applicationStatus, jobIds, candidateIds } = criteria || {};
    if (candidateIds?.length) query.andWhere('candidate.id IN (:...candidateIds)', { candidateIds });
    if (location) query.andWhere('candidate.location ILIKE :location', { location: `%${location}%` });
    if (skills?.length) {
      query.andWhere(
        `EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(candidate.skills, '[]')::jsonb) skill
                 WHERE LOWER(skill) IN (:...skills))`,
        { skills: skills.map((s) => s.toLowerCase()) },
      );
    }
    // One application has to satisfy both the job and the stage.
    if (jobIds?.length || applicationStatus?.length) {
      query.andWhere(
        `EXISTS (SELECT 1 FROM applications a WHERE a."candidateId" = candidate.id
           ${jobIds?.length ? 'AND a."jobId" IN (:...jobIds)' : ''}
           ${applicationStatus?.length ? 'AND a.status::text IN (:...applicationStatus)' : ''})`,
        { jobIds, applicationStatus },
      );
    }
    return query;
  }

  // ---- Sending -------------------------------------------------------------------------

  async schedule(id: string, tenantId: string, scheduledAt: Date) {
    const campaign = await this.get(id, tenantId);
    if (scheduledAt.getTime() <= Date.now()) {
      throw new BadRequestException('Choose a time in the future');
    }
    this.requireEmail();
    const { total } = await this.audience(tenantId, campaign.recipientCriteria);
    if (!total) throw new BadRequestException('Nobody matches this audience');
    await this.move(id, [DRAFT, SCHEDULED], { status: SCHEDULED, scheduledAt }, 'scheduled');
    return this.get(id, tenantId);
  }

  async send(id: string, tenantId: string) {
    const campaign = await this.get(id, tenantId);
    this.requireEmail();
    await this.start(campaign);
    return this.get(id, tenantId);
  }

  async pause(id: string, tenantId: string) {
    await this.get(id, tenantId);
    await this.move(id, [SCHEDULED, SENDING], { status: PAUSED }, 'paused');
    return this.get(id, tenantId);
  }

  async resume(id: string, tenantId: string) {
    const { totalRecipients } = await this.get(id, tenantId);
    this.requireEmail();
    // One that was paused before it began waits for its time again, or starts now if that has passed.
    await this.move(id, [PAUSED], { status: totalRecipients ? SENDING : SCHEDULED }, 'resumed');
    if (totalRecipients) this.run(id);
    else await this.tick();
    return this.get(id, tenantId);
  }

  async cancel(id: string, tenantId: string) {
    await this.get(id, tenantId);
    await this.move(id, [SCHEDULED, SENDING, PAUSED], { status: CANCELLED }, 'cancelled');
    return this.get(id, tenantId);
  }

  /** Starts what is due and picks up campaigns a stopped server left behind. */
  async tick(): Promise<void> {
    const due = await this.campaigns.findBy({
      status: SCHEDULED,
      scheduledAt: LessThanOrEqual(new Date()),
    });
    for (const campaign of due) {
      try {
        await this.start(campaign);
      } catch (error) {
        this.logger.warn(`Scheduled campaign ${campaign.id} did not start: ${error.message}`);
        await this.campaigns.update({ id: campaign.id, status: SCHEDULED }, { status: DRAFT });
      }
    }
    await this.recipients.update(
      { status: RecipientStatus.SENDING, updatedAt: LessThan(new Date(Date.now() - STUCK_AFTER_MS)) },
      {
        status: RecipientStatus.FAILED,
        error: 'Interrupted while sending. Not repeated, because it may have arrived.',
      },
    );
    for (const { id } of await this.campaigns.findBy({ status: SENDING })) this.run(id);
  }

  /** Resolves when no campaign is being sent by this server. */
  async idle(): Promise<void> {
    while (this.running.size) await Promise.all(this.running.values());
  }

  private async start(campaign: EmailCampaign): Promise<void> {
    const { id, tenantId } = campaign;
    await this.dataSource.transaction(async (manager) => {
      const { affected } = await manager.update(
        EmailCampaign,
        { id, status: In([DRAFT, SCHEDULED]) },
        { status: SENDING },
      );
      if (!affected) throw new BadRequestException('This campaign has already been sent or stopped');
      const people = await this.matching(tenantId, campaign.recipientCriteria).getMany();
      if (!people.length) throw new BadRequestException('Nobody matches this audience');
      await manager.save(
        people.map(({ id: candidateId, email, firstName, lastName }) =>
          manager.create(CampaignRecipient, { campaignId: id, candidateId, email, firstName, lastName }),
        ),
        { chunk: 500 },
      );
      await manager.update(EmailCampaign, id, { totalRecipients: people.length });
    });
    this.run(id);
  }

  private run(id: string): void {
    if (this.running.has(id)) return;
    const work = this.deliver(id)
      .catch((error) => this.logger.error(`Campaign ${id} stopped: ${error.message}`))
      .finally(() => this.running.delete(id));
    this.running.set(id, work);
  }

  private async deliver(id: string): Promise<void> {
    const campaign = await this.campaigns.findOneByOrFail({ id });
    const tenant = await this.dataSource.manager.findOneByOrFail(Tenant, { id: campaign.tenantId });
    for (let recipient = await this.claim(id); recipient; recipient = await this.claim(id)) {
      const result = await this.email
        .sendEmail(this.compose(campaign, recipient, tenant.name))
        .catch((error) => ({ success: false, error: error.message }));
      await this.recipients.update(recipient.id, {
        status: result.success ? RecipientStatus.SENT : RecipientStatus.FAILED,
        error: result.success ? null : result.error || 'Not accepted by the mail server',
      });
      await this.campaigns.increment({ id }, result.success ? 'sentCount' : 'failedCount', 1);
      await new Promise((resolve) => setTimeout(resolve, PAUSE_BETWEEN_EMAILS_MS));
    }
    await this.finish(id);
  }

  /** Takes one person off the list, unless the campaign was paused. Safe with several servers. */
  private async claim(id: string): Promise<CampaignRecipient | null> {
    const [rows] = await this.dataSource.query(
      `UPDATE campaign_recipients SET status = 'sending', "updatedAt" = now()
        WHERE id = (SELECT r.id FROM campaign_recipients r
                      JOIN email_campaigns c ON c.id::text = r."campaignId"::text
                     WHERE c.id = $1 AND c.status = 'sending' AND r.status = 'pending'
                     LIMIT 1 FOR UPDATE OF r SKIP LOCKED)
        RETURNING *`,
      [id],
    );
    return rows[0] || null;
  }

  private async finish(id: string): Promise<void> {
    const open = await this.recipients.existsBy({
      campaignId: id,
      status: In([RecipientStatus.PENDING, RecipientStatus.SENDING]),
    });
    if (open) return;
    const { affected } = await this.campaigns.update(
      { id, status: SENDING },
      { status: SENT, sentAt: new Date() },
    );
    if (!affected) return;
    const campaign = await this.campaigns.findOneByOrFail({ id });
    await this.activity.logActivity({
      tenantId: campaign.tenantId,
      activityType: ActivityType.CAMPAIGN_SENT,
      entityType: 'campaign',
      entityId: id,
      entityName: campaign.name,
      description: `Campaign ${campaign.name} was sent to ${campaign.sentCount} of ${campaign.totalRecipients} people`,
    });
  }

  private compose(campaign: EmailCampaign, recipient: CampaignRecipient, companyName: string) {
    const values: Record<string, string> = {
      firstName: recipient.firstName,
      lastName: recipient.lastName,
      email: recipient.email,
      companyName,
    };
    const fill = (template: string) =>
      template.replace(/{{\s*(\w+)\s*}}/g, (match, key) => values[key] ?? match);
    const token = this.token(recipient.candidateId);
    const unsubscribeUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/unsubscribe?token=${token}`;
    const text = fill(campaign.textContent);
    const paragraphs = escapeHtml(text)
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
      .join('');
    return {
      to: recipient.email,
      subject: fill(campaign.subject),
      text: `${text}\n\n--\n${companyName}. Unsubscribe: ${unsubscribeUrl}`,
      html:
        `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;max-width:600px;margin:auto;color:#1f2933">` +
        `${paragraphs}<p style="margin-top:32px;font-size:12px;color:#6b7280">${escapeHtml(companyName)}. ` +
        `<a href="${unsubscribeUrl}" style="color:#6b7280">Unsubscribe</a></p></div>`,
      unsubscribeUrl,
    };
  }

  // ---- Unsubscribing --------------------------------------------------------------------

  async unsubscribe(token: string): Promise<void> {
    const [candidateId] = token.split('.');
    const expected = Buffer.from(this.token(candidateId));
    const given = Buffer.from(token);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new BadRequestException('This unsubscribe link is not valid');
    }
    await this.dataSource.manager.update(Candidate, { id: candidateId }, { emailOptOut: true });
  }

  /** Signed, so nobody can unsubscribe others by guessing ids. It works for as long as the email exists. */
  private token(candidateId: string): string {
    const signature = createHmac('sha256', process.env.JWT_SECRET || '')
      .update(`unsubscribe:${candidateId}`)
      .digest('base64url');
    return `${candidateId}.${signature}`;
  }

  // ---- Helpers -----------------------------------------------------------------------------

  private requireEmail() {
    if (!this.email.isReady()) {
      throw new BadRequestException('Email is not set up on this server, so nothing can be sent');
    }
  }

  private async move(id: string, from: CampaignStatus[], changes: object, what: string) {
    const { affected } = await this.campaigns.update({ id, status: In(from) }, changes);
    if (!affected) throw new BadRequestException(`This campaign can no longer be ${what}`);
  }
}
