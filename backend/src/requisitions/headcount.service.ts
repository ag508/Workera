import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Job, JobStatus } from '../database/entities/job.entity';
import { AuditAction, JobRequisition, RequisitionStatus } from '../database/entities/requisitions';
import { BudgetService } from './budget.service';
import { RequisitionAuditService } from './requisition-audit.service';

const HIRING = [
  RequisitionStatus.APPROVED,
  RequisitionStatus.POSTED,
  RequisitionStatus.ACTIVE_HIRING,
];

const words = (status: RequisitionStatus) => status.toLowerCase().replace(/_/g, ' ');

/**
 * Keeps a requisition in step with the job created from it. Jobs without a
 * requisition pass straight through, so callers never have to check.
 */
@Injectable()
export class HeadcountService {
  constructor(
    private readonly budget: BudgetService,
    private readonly audit: RequisitionAuditService,
  ) {}

  /** A job may only be advertised while its requisition is approved. */
  async jobPublished(manager: EntityManager, job: Job, userId?: string): Promise<void> {
    const requisition = await this.lock(manager, job.requisitionId);
    if (!requisition) return;
    this.requireHiring(requisition, 'published');
    if (requisition.status !== RequisitionStatus.APPROVED) return;
    await manager.update(JobRequisition, requisition.id, {
      status: RequisitionStatus.POSTED,
      postedAt: new Date(),
      postedChannels: job.channels || [],
    });
    await this.audit.record(manager, requisition, {
      action: AuditAction.POST,
      did: `posted ${requisition.requisitionNumber}`,
      userId,
    });
  }

  async applicationReceived(manager: EntityManager, job: Job): Promise<void> {
    if (!job.requisitionId) return;
    await manager.update(
      JobRequisition,
      { id: job.requisitionId, status: RequisitionStatus.POSTED },
      { status: RequisitionStatus.ACTIVE_HIRING },
    );
  }

  /** Counts hires (positive) or undone hires (negative) against the approved headcount. */
  async hired(
    manager: EntityManager,
    requisitionId: string | null,
    count: number,
    userId?: string,
  ): Promise<void> {
    const requisition = await this.lock(manager, requisitionId);
    if (!requisition) return;
    const { headcount, headcountFilled, requisitionNumber } = requisition;
    if (count > 0) {
      if (requisition.status === RequisitionStatus.FILLED || headcountFilled + count > headcount) {
        throw new BadRequestException(
          `${requisitionNumber} is approved for ${headcount} and ${headcountFilled} already filled`,
        );
      }
      this.requireHiring(requisition, 'filled');
    }

    await this.budget.spend(manager, requisition, count);
    const filled = Math.max(0, headcountFilled + count);
    const full = filled >= headcount;
    const status =
      count > 0
        ? full
          ? RequisitionStatus.FILLED
          : RequisitionStatus.ACTIVE_HIRING
        : requisition.status === RequisitionStatus.FILLED
          ? RequisitionStatus.ACTIVE_HIRING
          : requisition.status;
    await manager.update(JobRequisition, requisition.id, {
      headcountFilled: filled,
      status,
      closedAt: full ? new Date() : requisition.status === RequisitionStatus.FILLED ? null : requisition.closedAt,
    });
    if (full) await this.closeJob(manager, requisition);
    await this.audit.record(manager, requisition, {
      action: AuditAction.FILL,
      did: `${count > 0 ? 'filled' : 'reopened'} ${Math.abs(count)} of ${headcount} on ${requisitionNumber}`,
      userId,
    });
  }

  async closeJob(manager: EntityManager, requisition: JobRequisition): Promise<void> {
    if (!requisition.jobId) return;
    await manager.update(
      Job,
      { id: requisition.jobId, status: JobStatus.POSTED },
      { status: JobStatus.CLOSED, closedAt: new Date() },
    );
  }

  private requireHiring(requisition: JobRequisition, what: string) {
    if (HIRING.includes(requisition.status)) return;
    throw new BadRequestException(
      `This job cannot be ${what}: ${requisition.requisitionNumber} is ${words(requisition.status)}`,
    );
  }

  private async lock(manager: EntityManager, id?: string | null): Promise<JobRequisition | null> {
    if (!id) return null;
    return manager.findOne(JobRequisition, { where: { id }, lock: { mode: 'pessimistic_write' } });
  }
}
