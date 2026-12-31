import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ActivityFeed, ActivityType } from '../database/entities/activity-feed.entity';
import { AuditAction, JobRequisition, RequisitionAuditLog } from '../database/entities/requisitions';
import { User } from '../database/entities/user.entity';
import { PRODUCT } from '../common/brand';

export interface AuditEntry {
  action: AuditAction;
  /** Completes "<name> ...", for example "rejected REQ-2026-00001: no budget". */
  did: string;
  /** Leave out when Workeon acted by itself. */
  userId?: string;
  changes?: { field: string; oldValue: any; newValue: any }[];
}

@Injectable()
export class RequisitionAuditService {
  constructor(
    @InjectRepository(RequisitionAuditLog)
    private readonly logs: Repository<RequisitionAuditLog>,
  ) {}

  /** Part of the caller's transaction: nothing changes without a record of it. */
  async record(
    manager: EntityManager,
    requisition: JobRequisition,
    { action, did, userId, changes }: AuditEntry,
  ): Promise<void> {
    const user = userId && (await manager.findOneBy(User, { id: userId }));
    const name = user ? `${user.firstName} ${user.lastName}`.trim() : PRODUCT;
    const { id, tenantId, requisitionNumber, jobTitle } = requisition;
    await manager.save(
      manager.create(RequisitionAuditLog, {
        tenantId,
        requisitionId: id,
        requisitionNumber,
        action,
        actionDescription: `${name} ${did}`,
        changes,
        changedBy: user ? user.id : null,
        changedByName: name,
        changedByEmail: user ? user.email : '',
        changedByRole: user ? user.role : null,
      }),
    );
    if (action === AuditAction.UPDATE) return;
    await manager.save(
      manager.create(ActivityFeed, {
        tenantId,
        activityType: ActivityType.REQUISITION_UPDATED,
        entityType: 'requisition',
        entityId: id,
        entityName: jobTitle,
        // Reasons stay in the audit trail; the feed is read by everyone.
        description: `${name} ${did.split(':')[0]}`,
        actorId: userId,
        actorName: name,
      }),
    );
  }

  list(tenantId: string, requisitionId: string): Promise<RequisitionAuditLog[]> {
    return this.logs.find({ where: { tenantId, requisitionId }, order: { createdAt: 'DESC' } });
  }
}
