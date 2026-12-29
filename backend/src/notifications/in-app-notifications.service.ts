import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { Notification, NotificationType } from '../database/entities/notification.entity';
import { User, UserRole } from '../database/entities/user.entity';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export interface CreateNotification {
  tenantId: string;
  /** Leave out to tell the whole hiring team; each person then has their own copy to read. */
  userId?: string;
  type: NotificationType;
  title: string;
  description: string;
  link?: string;
  metadata?: Record<string, any>;
}

@Injectable()
export class InAppNotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
    private readonly realtime: RealtimeGateway,
  ) {}

  async create({ userId, ...fields }: CreateNotification): Promise<void> {
    const { tenantId } = fields;
    const recipients = userId
      ? [userId]
      : (
          await this.notifications.manager.find(User, {
            select: { id: true },
            where: { tenantId, isActive: true, role: Not(UserRole.VIEWER) },
          })
        ).map((user) => user.id);
    const saved = await this.notifications.save(
      recipients.map((id) => this.notifications.create({ ...fields, userId: id })),
    );
    for (const notification of saved) {
      this.realtime.sendToUser(notification.userId, {
        type: 'notification',
        data: notification,
        tenantId,
        timestamp: new Date(),
      });
    }
  }

  async list(userId: string, options: { unreadOnly?: boolean; limit?: number; offset?: number }) {
    const [[notifications, total], unreadCount] = await Promise.all([
      this.notifications.findAndCount({
        where: options.unreadOnly ? { userId, isRead: false } : { userId },
        order: { createdAt: 'DESC' },
        take: options.limit ?? 50,
        skip: options.offset ?? 0,
      }),
      this.notifications.countBy({ userId, isRead: false }),
    ]);
    return { notifications, total, unreadCount };
  }

  async markAsRead(id: string, userId: string): Promise<void> {
    const { affected } = await this.notifications.update({ id, userId }, { isRead: true });
    if (!affected) throw new NotFoundException('Notification not found');
  }

  async markAllAsRead(userId: string): Promise<number> {
    return (await this.notifications.update({ userId, isRead: false }, { isRead: true })).affected || 0;
  }

  async delete(id: string, userId: string): Promise<void> {
    const { affected } = await this.notifications.delete({ id, userId });
    if (!affected) throw new NotFoundException('Notification not found');
  }

  async deleteRead(userId: string): Promise<number> {
    return (await this.notifications.delete({ userId, isRead: true })).affected || 0;
  }

  // ---- Common events ------------------------------------------------------------

  notifyNewApplication(tenantId: string, name: string, jobTitle: string, applicationId: string) {
    return this.notifyApplicationEvent(
      tenantId,
      'New application',
      `${name} applied for ${jobTitle}.`,
      applicationId,
    );
  }

  notifyApplicationEvent(tenantId: string, title: string, description: string, applicationId: string) {
    return this.create({
      tenantId,
      type: NotificationType.APPLICATION,
      title,
      description,
      link: `/dashboard/applications/${applicationId}`,
      metadata: { applicationId },
    });
  }

  notifyInterviewScheduled(
    tenantId: string,
    candidateName: string,
    jobTitle: string,
    scheduledAt: Date,
    interviewId: string,
  ) {
    return this.create({
      tenantId,
      type: NotificationType.INTERVIEW,
      title: 'Interview scheduled',
      // The time is in the metadata: only the reader's browser knows their timezone.
      description: `Interview with ${candidateName} for ${jobTitle}.`,
      link: '/dashboard/interviews',
      metadata: { interviewId, scheduledAt },
    });
  }
}
