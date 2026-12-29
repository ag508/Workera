import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { CandidateUser } from '../database/entities/candidate-user.entity';
import { Candidate } from '../database/entities/candidate.entity';
import { Message } from '../database/entities/message.entity';
import { NotificationType } from '../database/entities/notification.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { User } from '../database/entities/user.entity';
import { WorkeraEmailService } from '../email/workera-email.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';

export interface NewMessage {
  to: string;
  subject: string;
  content: string;
  jobTitle?: string;
  sendEmailNotification?: boolean;
}

export interface MessageFilters {
  unread?: boolean;
  starred?: boolean;
  archived?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}

/** An answer to one of our emails. */
export interface EmailAnswer {
  about: { kind: 't' | 'u'; id: string };
  from: string;
  subject: string;
  content: string;
  emailId: string;
  /** The mailbox it arrived in. */
  mailbox: string;
}

interface Person {
  email: string;
  name: string;
  avatar?: string;
  userId?: string;
  candidateId?: string;
}

/**
 * A thread is a first message plus its replies. Only its two participants can
 * see it, and "unread" always means unread by the person asking.
 */
@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    @InjectRepository(Message) private readonly messages: Repository<Message>,
    private readonly bell: InAppNotificationsService,
    private readonly email: WorkeraEmailService,
  ) {}

  async sendMessage(from: AuthUser, dto: NewMessage): Promise<Message> {
    const recipient = await this.findPerson(from.tenantId, dto.to);
    if (!recipient) {
      throw new BadRequestException('You can only message your candidates and teammates');
    }
    const sender = await this.senderOf(from);
    return this.deliver(from.tenantId, sender, recipient, dto);
  }

  async replyToMessage(id: string, from: AuthUser, content: string, sendEmailNotification?: boolean) {
    const root = await this.thread(id, from.tenantId, from.email);
    const mine = root.senderEmail === from.email;
    const recipient: Person = (await this.findPerson(
      from.tenantId,
      mine ? root.recipientEmail : root.senderEmail,
    )) || {
      email: mine ? root.recipientEmail : root.senderEmail,
      name: mine ? root.recipientName : root.senderName,
    };
    const sender = await this.senderOf(from);
    return this.deliver(from.tenantId, sender, recipient, {
      to: recipient.email,
      subject: `Re: ${root.subject}`,
      content,
      jobTitle: root.jobTitle,
      sendEmailNotification,
    }, root);
  }

  /** Adds an answer that came by email to its conversation, or starts one with the teammate it is for. */
  async receiveEmail(tenantId: string, answer: EmailAnswer): Promise<void> {
    const { about, content, emailId } = answer;
    const from = answer.from.toLowerCase();
    let root = about.kind === 't' ? await this.rootOf(about.id, tenantId) : undefined;
    if (about.kind === 't' && !root) return;

    const teammate = root
      ? (await this.findPerson(tenantId, root.senderEmail, true)) || (await this.findPerson(tenantId, root.recipientEmail, true))
      : await this.userById(tenantId, about.id);
    if (!teammate) return;

    const sides = root && [root.senderEmail, root.recipientEmail].map((e) => e.toLowerCase());
    const sender = await this.findPerson(tenantId, from);
    if (!sender || (sides && !sides.includes(from)) || sender.email === teammate.email && !root) {
      // Someone answered from another address. Who that is, is for a person to judge.
      await this.bell.create({
        tenantId,
        userId: teammate.userId,
        type: NotificationType.MESSAGE,
        title: `Answer from an unknown address: ${from}`,
        description: `"${content.slice(0, 120)}" Read it in the mailbox ${answer.mailbox}.`,
        link: '/dashboard/inbox',
      });
      return;
    }

    const subject = answer.subject.replace(/^((re|aw|sv|antw|r|fwd?|wg)\s*:\s*)+/i, '').trim() || 'Your email';
    root ||= await this.latestAbout(tenantId, subject, from, teammate.email);
    const recipient = !root
      ? teammate
      : root.senderEmail.toLowerCase() === from
        ? (await this.findPerson(tenantId, root.recipientEmail)) || { email: root.recipientEmail, name: root.recipientName }
        : (await this.findPerson(tenantId, root.senderEmail)) || { email: root.senderEmail, name: root.senderName };
    try {
      await this.deliver(tenantId, sender, recipient, {
        to: recipient.email,
        subject: root ? `Re: ${root.subject}` : subject.slice(0, 200),
        content,
        jobTitle: root?.jobTitle,
      }, root, emailId);
    } catch (error) {
      // Another server was reading the same mailbox and took it in first.
      if (error.code !== '23505') throw error;
    }
  }

  async getMessages(tenantId: string, email: string, filters: MessageFilters = {}) {
    const { unread, starred, archived = false, search, limit = 50, offset = 0 } = filters;
    const query = this.messages
      .createQueryBuilder('message')
      .addSelect(['message.starredBy', 'message.archivedBy', 'message.deletedBy'])
      .leftJoinAndSelect('message.replies', 'reply')
      .where('message.tenantId = :tenantId and message.parentId IS NULL', { tenantId })
      .andWhere('(message.recipientEmail = :email OR message.senderEmail = :email)', { email })
      .andWhere('NOT (:email = ANY(message.deletedBy))')
      .andWhere(`${archived ? '' : 'NOT '}(:email = ANY(message.archivedBy))`);

    if (unread !== undefined) {
      const mineUnread = `EXISTS (SELECT 1 FROM messages m WHERE (m.id = message.id OR m."parentId" = message.id) AND m."recipientEmail" = :email AND m.unread)`;
      query.andWhere(unread ? mineUnread : `NOT ${mineUnread}`);
    }
    if (starred !== undefined) query.andWhere(`${starred ? '' : 'NOT '}(:email = ANY(message.starredBy))`);
    if (search) {
      query.andWhere(
        new Brackets((where) =>
          where
            .where('message.subject ILIKE :search')
            .orWhere('message.content ILIKE :search')
            .orWhere('message.senderName ILIKE :search')
            .orWhere('message.recipientName ILIKE :search'),
        ),
        { search: `%${search}%` },
      );
    }

    // `updatedAt` on the first message moves with every reply.
    const [messages, total] = await query
      .orderBy('message.updatedAt', 'DESC')
      .addOrderBy('reply.createdAt', 'ASC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    return { messages: messages.map((m) => this.asSeenBy(m, email)), total };
  }

  async getThread(id: string, tenantId: string, email: string): Promise<Message> {
    return this.asSeenBy(await this.thread(id, tenantId, email), email);
  }

  async markAsRead(id: string, tenantId: string, email: string): Promise<Message> {
    const root = await this.thread(id, tenantId, email);
    // A query, not save(): reading must not reorder the inbox.
    await this.messages
      .createQueryBuilder()
      .update()
      .set({ unread: false, updatedAt: () => '"updatedAt"' })
      .where('(id = :id OR "parentId" = :id) AND "recipientEmail" = :email', { id: root.id, email })
      .execute();
    return this.getThread(root.id, tenantId, email);
  }

  async markAllAsRead(tenantId: string, email: string): Promise<number> {
    const { affected } = await this.messages
      .createQueryBuilder()
      .update()
      .set({ unread: false, updatedAt: () => '"updatedAt"' })
      .where('"tenantId" = :tenantId AND "recipientEmail" = :email AND unread', { tenantId, email })
      .execute();
    return affected || 0;
  }

  getUnreadCount(tenantId: string, email: string): Promise<number> {
    return this.messages.count({ where: { tenantId, recipientEmail: email, unread: true } });
  }

  toggleStar(id: string, tenantId: string, email: string): Promise<Message> {
    return this.flag(id, tenantId, email, 'starredBy', (root) => !root.starredBy.includes(email));
  }

  setArchived(id: string, tenantId: string, email: string, archived: boolean): Promise<Message> {
    return this.flag(id, tenantId, email, 'archivedBy', () => archived);
  }

  async deleteMessage(id: string, tenantId: string, email: string): Promise<void> {
    const root = await this.markAsRead(id, tenantId, email);
    await this.flag(root.id, tenantId, email, 'deletedBy', () => true);
    const { deletedBy } = await this.thread(root.id, tenantId, email, true);
    // The other person keeps their copy until they delete it too.
    if (![root.senderEmail, root.recipientEmail].every((person) => deletedBy.includes(person))) return;
    await this.messages.manager.transaction(async (manager) => {
      await manager.delete(Message, { parentId: root.id });
      await manager.delete(Message, { id: root.id });
    });
  }

  // ---- Helpers --------------------------------------------------------------------

  private async deliver(
    tenantId: string,
    sender: Person,
    recipient: Person,
    dto: NewMessage,
    root?: Message,
    emailId?: string,
  ): Promise<Message> {
    const message = await this.messages.save(
      this.messages.create({
        tenantId,
        senderName: sender.name,
        senderEmail: sender.email,
        senderAvatar: sender.avatar,
        recipientEmail: recipient.email,
        recipientName: recipient.name,
        subject: dto.subject,
        content: dto.content,
        preview: dto.content.length > 150 ? `${dto.content.slice(0, 150)}...` : dto.content,
        candidateId: recipient.candidateId || sender.candidateId,
        jobTitle: dto.jobTitle,
        parentId: root?.id,
        emailId,
      }),
    );
    if (root) {
      // A new reply brings the thread back to the top of both inboxes.
      await this.messages.update(root.id, { archivedBy: [], deletedBy: [], updatedAt: new Date() });
    }

    try {
      if (recipient.userId) {
        await this.bell.create({
          tenantId,
          userId: recipient.userId,
          type: NotificationType.MESSAGE,
          title: `Message from ${sender.name}`,
          description: message.preview,
          link: `/dashboard/inbox?messageId=${root?.id || message.id}`,
        });
      }
      if (dto.sendEmailNotification !== false) {
        const tenant = await this.messages.manager.findOneBy(Tenant, { id: tenantId });
        const base = process.env.FRONTEND_URL || 'http://localhost:3000';
        const { success } = await this.email.sendNewMessageNotification(recipient.email, {
          recipientName: recipient.name || 'there',
          senderName: sender.name,
          companyName: tenant?.name || 'Workera',
          sentAt: `${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`,
          messagePreview: message.preview,
          messageUrl: `${base}${recipient.userId ? '/dashboard/inbox' : `/portal/messages?company=${encodeURIComponent(tenant?.domain || '')}`}`,
        }, { tenantId, email: sender.email, threadId: root?.id || message.id });
        if (success) {
          message.emailNotificationSent = true;
          await this.messages.update(message.id, { emailNotificationSent: true });
        }
      }
    } catch (error) {
      this.logger.error(`Message ${message.id} was saved but not announced: ${error.message}`);
    }
    delete message.emailId;
    return message;
  }

  /** The thread that contains `id`, if this person takes part in it. */
  private async thread(id: string, tenantId: string, email: string, evenDeleted = false): Promise<Message> {
    const root = await this.rootOf(id, tenantId);
    if (
      !root ||
      ![root.senderEmail, root.recipientEmail].includes(email) ||
      (root.deletedBy.includes(email) && !evenDeleted)
    ) {
      throw new NotFoundException('Message not found');
    }
    return root;
  }

  private async rootOf(id: string, tenantId: string): Promise<Message | null> {
    const found = await this.messages.findOneBy({ id, tenantId });
    return (
      found &&
      this.messages
        .createQueryBuilder('message')
        .addSelect(['message.starredBy', 'message.archivedBy', 'message.deletedBy'])
        .leftJoinAndSelect('message.replies', 'reply')
        .where('message.id = :id AND message.tenantId = :tenantId AND message.parentId IS NULL', {
          id: found.parentId || found.id,
          tenantId,
        })
        .orderBy('reply.createdAt', 'ASC')
        .getOne()
    );
  }

  /** So that a second answer to the same email continues the conversation the first one started. */
  private latestAbout(tenantId: string, subject: string, one: string, other: string): Promise<Message | null> {
    return this.messages
      .createQueryBuilder('message')
      .where('message.tenantId = :tenantId AND message.parentId IS NULL AND message.subject = :subject', { tenantId, subject })
      .andWhere('LOWER(message.senderEmail) IN (:...both) AND LOWER(message.recipientEmail) IN (:...both)', {
        both: [one, other.toLowerCase()],
      })
      .orderBy('message.updatedAt', 'DESC')
      .getOne();
  }

  private async userById(tenantId: string, id: string): Promise<Person | null> {
    const user = await this.messages.manager.findOneBy(User, { id, tenantId });
    return user && this.findPerson(tenantId, user.email, true);
  }

  private asSeenBy(root: Message, email: string): Message {
    root.unread = [root, ...(root.replies || [])].some((m) => m.recipientEmail === email && m.unread);
    const { starredBy, archivedBy, deletedBy: _deletedBy, ...message } = root;
    return { ...message, starred: starredBy.includes(email), archived: archivedBy.includes(email) } as Message;
  }

  private async flag(
    id: string,
    tenantId: string,
    email: string,
    column: 'starredBy' | 'archivedBy' | 'deletedBy',
    wanted: (root: Message) => boolean,
  ): Promise<Message> {
    const root = await this.thread(id, tenantId, email);
    const on = wanted(root);
    // Changed in the database, so that both people can do this at the same moment.
    await this.messages
      .createQueryBuilder()
      .update()
      .set({
        [column]: () => `${on ? 'array_append' : ''}(array_remove("${column}", :email)${on ? ', :email' : ''})`,
        updatedAt: () => '"updatedAt"',
      })
      .where('id = :id', { id: root.id })
      .setParameters({ email })
      .execute();
    const others = root[column].filter((e) => e !== email);
    root[column] = on ? [...others, email] : others;
    return this.asSeenBy(root, email);
  }

  private async senderOf(from: AuthUser): Promise<Person> {
    const entity = from.type === 'candidate' ? CandidateUser : User;
    const account: any = await this.messages.manager.findOneByOrFail(entity as any, {
      id: from.userId,
    });
    return {
      email: account.email,
      name: `${account.firstName || ''} ${account.lastName || ''}`.trim() || account.email,
      avatar: account.avatar || account.profilePictureUrl,
      userId: from.type === 'user' ? from.userId : undefined,
    };
  }

  private async findPerson(tenantId: string, address: string, teammate = false): Promise<Person | null> {
    const email = address.trim().toLowerCase();
    const find = <T>(entity: new () => T) =>
      this.messages.manager
        .createQueryBuilder(entity, 'person')
        .where('LOWER(person.email) = :email and person.tenantId = :tenantId', { email, tenantId })
        .getOne() as Promise<any>;

    const user = await find(User);
    if (teammate && !user) return null;
    const person = user || (await find(Candidate)) || (await find(CandidateUser));
    if (!person) return null;
    return {
      email: person.email,
      name: `${person.firstName || ''} ${person.lastName || ''}`.trim(),
      userId: user?.id,
      candidateId: person instanceof Candidate ? person.id : undefined,
    };
  }
}
