import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, LessThan, Repository } from 'typeorm';
import { ActivityFeed, ActivityType } from '../database/entities/activity-feed.entity';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export interface NewActivity {
  tenantId: string;
  activityType: ActivityType;
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  entityType: string;
  entityId: string;
  entityName?: string;
  description: string;
  metadata?: { oldValue?: any; newValue?: any; changes?: string[]; additionalInfo?: any };
}

export interface ActivityFilters {
  entityType?: string;
  entityId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

@Injectable()
export class ActivityFeedService {
  constructor(
    @InjectRepository(ActivityFeed) private readonly activities: Repository<ActivityFeed>,
    private readonly realtime: RealtimeGateway,
  ) {}

  async logActivity(activity: NewActivity): Promise<ActivityFeed> {
    const saved = await this.activities.save(this.activities.create(activity));
    this.realtime.broadcastToTenant(activity.tenantId, {
      type: 'activity_created',
      data: { activity: saved },
      tenantId: activity.tenantId,
      timestamp: new Date(),
    });
    return saved;
  }

  async list(tenantId: string, { entityType, entityId, search, limit = 50, offset = 0 }: ActivityFilters) {
    const where: FindOptionsWhere<ActivityFeed> = { tenantId };
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    if (search) where.description = ILike(`%${search}%`);
    const [activities, total] = await this.activities.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
    return { activities, total };
  }

  async purge(tenantId: string, daysToKeep: number): Promise<number> {
    const { affected } = await this.activities.delete({
      tenantId,
      createdAt: LessThan(new Date(Date.now() - daysToKeep * 86400000)),
    });
    return affected || 0;
  }
}
