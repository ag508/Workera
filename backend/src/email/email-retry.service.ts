import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource, ILike, In } from 'typeorm';
import { Candidate } from '../database/entities/candidate.entity';
import { NotificationType } from '../database/entities/notification.entity';
import { OutgoingEmail } from '../database/entities/outgoing-email.entity';
import { User, UserRole } from '../database/entities/user.entity';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { readUnsubscribe } from './unsubscribe';
import { SendEmailOptions, WorkeraEmailService } from './workera-email.service';

const EVERY_MINUTES = 0.25;

/** Sends what could not be sent at once, and says so when it has to give up. */
@Injectable()
export class EmailRetryService implements OnModuleInit {
  private readonly logger = new Logger(EmailRetryService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly email: WorkeraEmailService,
    private readonly bell: InAppNotificationsService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.scheduler.every(EVERY_MINUTES, 'Emails', () => this.run());
  }

  async run(): Promise<void> {
    if (this.email.isReady()) {
      for (let row = await this.claim(); row; row = await this.claim()) {
        const options = this.email.open(row);
        if (!options || row.keepUntil <= new Date()) await this.email.giveUp(row, row.error || 'It could not be sent in time');
        else if (await this.unwanted(options)) await this.outgoing.delete(row.id);
        // If the provider cannot be reached, the others would fail as well.
        else if ((await this.email.attempt(row, options)).queued) break;
      }
    }
    await this.report();
  }

  private get outgoing() {
    return this.dataSource.getRepository(OutgoingEmail);
  }

  /** Safe with several servers. If this one stops, another takes over when the time has passed. */
  private async claim(): Promise<OutgoingEmail | undefined> {
    const [[row]] = await this.dataSource.query(
      `UPDATE outgoing_emails SET "nextTryAt" = now() + interval '5 minutes'
        WHERE id = (SELECT id FROM outgoing_emails WHERE NOT lost AND "nextTryAt" <= now()
                     ORDER BY "nextTryAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING *`,
    );
    return row;
  }

  /** Someone may have unsubscribed while the email was waiting. */
  private async unwanted({ unsubscribeUrl }: SendEmailOptions): Promise<boolean> {
    const id = unsubscribeUrl && readUnsubscribe(new URL(unsubscribeUrl).searchParams.get('token'));
    return !!id && !(await this.dataSource.manager.existsBy(Candidate, { id, emailOptOut: false }));
  }

  private async report(): Promise<void> {
    const [lost]: [OutgoingEmail[]] = await this.dataSource.query('DELETE FROM outgoing_emails WHERE lost RETURNING *');
    const groups = new Map<string, OutgoingEmail[]>();
    for (const row of lost) {
      this.logger.error(`Gave up on an email to ${row.to} after ${row.attempts} tries: ${row.error}`);
      if (!row.tenantId || row.quiet) continue;
      const key = `${row.tenantId} ${row.teammate || ''}`;
      groups.set(key, [...(groups.get(key) || []), row]);
    }
    for (const rows of groups.values()) {
      await this.tell(rows).catch((error) => this.logger.error(`Could not report lost emails: ${error.message}`));
    }
  }

  private async tell(rows: OutgoingEmail[]): Promise<void> {
    const [{ tenantId, teammate, error }] = rows;
    const { manager } = this.dataSource;
    const people = [...new Set(rows.map((row) => row.to))];
    const candidates = await manager.find(Candidate, {
      select: { id: true },
      where: people.map((email) => ({ tenantId, email: ILike(email.replace(/[\\%_]/g, '\\$&')) })),
    });
    const author = teammate && (await manager.findOneBy(User, { tenantId, email: teammate, isActive: true }));
    const users = author ? [author] : await manager.findBy(User, { tenantId, role: In([UserRole.ADMIN]), isActive: true });
    const more = people.length > 3 ? ` and ${people.length - 3} more` : '';
    for (const { id: userId } of users) {
      await this.bell.create({
        tenantId,
        userId,
        type: NotificationType.ALERT,
        title: rows.length === 1 ? 'An email did not go out' : `${rows.length} emails did not go out`,
        description: `To ${people.slice(0, 3).join(', ')}${more}. ${error}`,
        link: candidates.length === 1 ? `/dashboard/candidates/${candidates[0].id}` : undefined,
        // So that the notice disappears together with the person's data.
        metadata: { candidateIds: candidates.map((c) => c.id) },
      });
    }
  }
}
