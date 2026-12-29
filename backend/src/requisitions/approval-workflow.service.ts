import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource, EntityManager, In, LessThanOrEqual } from 'typeorm';
import {
  ApprovalDecision,
  ApprovalRule,
  ApprovalStatus,
  ApprovalTransaction,
  ApproverRole,
  AuditAction,
  BusinessUnit,
  Department,
  JobGrade,
  JobRequisition,
  RequisitionPriority,
  RequisitionStatus,
  SLAStatus,
} from '../database/entities/requisitions';
import { NotificationType } from '../database/entities/notification.entity';
import { User, UserRole } from '../database/entities/user.entity';
import { WorkeraEmailService } from '../email/workera-email.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { RequisitionAuditService } from './requisition-audit.service';

/** Business days an approver has, by priority (requirements, section 7.2). */
const SLA_DAYS: Record<RequisitionPriority, number> = {
  [RequisitionPriority.LOW]: 7,
  [RequisitionPriority.NORMAL]: 5,
  [RequisitionPriority.HIGH]: 3,
  [RequisitionPriority.CRITICAL]: 1,
};
const REMIND_AFTER = 0.75;

const COMPARE = {
  gt: (a: number, b: number) => a > b,
  gte: (a: number, b: number) => a >= b,
  lt: (a: number, b: number) => a < b,
  lte: (a: number, b: number) => a <= b,
  eq: (a: number, b: number) => a === b,
};

const fullName = (user: User) => `${user.firstName} ${user.lastName}`.trim();

export function dueDate(priority: RequisitionPriority, from = new Date()): Date {
  const due = new Date(from);
  for (let left = SLA_DAYS[priority]; left > 0; ) {
    due.setDate(due.getDate() + 1);
    if (due.getDay() !== 0 && due.getDay() !== 6) left--;
  }
  return due;
}

export function ruleApplies(rule: ApprovalRule, req: JobRequisition, grade: JobGrade): boolean {
  const c = rule.conditions || {};
  switch (rule.conditionType) {
    case 'ALL':
      return true;
    case 'REQUISITION_TYPE':
      return !!c.requisitionTypes?.includes(req.requisitionType);
    case 'SALARY_THRESHOLD': {
      const limit = c.salaryCompareToGrade
        ? grade.salaryMax * (c.salaryGradeMultiplier ?? 1)
        : c.salaryValue;
      return COMPARE[c.salaryOperator](req.salaryMax, limit);
    }
    case 'GRADE_LEVEL':
      return COMPARE[c.gradeLevelOperator](grade.level, c.gradeLevel);
    case 'HEADCOUNT':
      return COMPARE[c.headcountOperator](req.headcount, c.headcountValue);
    case 'DEPARTMENT':
      return !!c.departmentIds?.includes(req.departmentId);
    case 'COST_CENTER':
      return !!c.costCenterIds?.includes(req.costCenterId);
    default:
      return false;
  }
}

export function slaStatus(approval: ApprovalTransaction, now = Date.now()): SLAStatus {
  if (approval.status !== ApprovalStatus.PENDING) return approval.slaStatus;
  const due = approval.dueDate.getTime();
  if (now >= due) return SLAStatus.OVERDUE;
  return now >= warnAt(approval) ? SLAStatus.WARNING : SLAStatus.ON_TRACK;
}

function warnAt({ activatedAt, createdAt, dueDate: due }: ApprovalTransaction): number {
  const start = (activatedAt || createdAt).getTime();
  return start + (due.getTime() - start) * REMIND_AFTER;
}

@Injectable()
export class ApprovalWorkflowService implements OnModuleInit {
  private readonly logger = new Logger(ApprovalWorkflowService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: RequisitionAuditService,
    private readonly bell: InAppNotificationsService,
    private readonly email: WorkeraEmailService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.scheduler.every(15, 'Approval deadlines', () => this.checkDeadlines());
  }

  // ---- Building the chain -------------------------------------------------------

  /** Who has to approve, in order. Nothing is saved, so this also serves as a preview. */
  async plan(manager: EntityManager, req: JobRequisition): Promise<ApprovalTransaction[]> {
    const { tenantId } = req;
    const [rules, grade, department, team] = await Promise.all([
      manager.find(ApprovalRule, {
        where: { tenantId, isActive: true },
        order: { approvalLevel: 'ASC', code: 'ASC' },
      }),
      manager.findOneByOrFail(JobGrade, { id: req.jobGradeId }),
      manager.findOneByOrFail(Department, { id: req.departmentId }),
      manager.find(User, { where: { tenantId, isActive: true }, order: { createdAt: 'ASC' } }),
    ]);
    const unit = await manager.findOneByOrFail(BusinessUnit, { id: department.businessUnitId });

    // Two rules may ask for the same role at one level; that is one approval.
    const needed = new Map<string, ApprovalRule>();
    for (const rule of rules.filter((r) => ruleApplies(r, req, grade))) {
      const key = `${rule.approvalLevel}:${rule.approverRole}:${rule.specificUserId || ''}`;
      if (!needed.has(key)) needed.set(key, rule);
    }
    const steps = [...needed.values()];
    // Skipped levels close up, so "step 2 of 3" is always true.
    const levels = [...new Set(steps.map((r) => r.approvalLevel))];

    return steps.map((rule) => {
      const approver = this.approverFor(rule, req, department, unit, team);
      return manager.create(ApprovalTransaction, {
        tenantId,
        requisitionId: req.id,
        approvalLevel: levels.indexOf(rule.approvalLevel) + 1,
        approverRole: rule.approverRole,
        approverUserId: approver.id,
        approverName: fullName(approver),
        approverEmail: approver.email,
        triggeredByRuleId: rule.id,
        ruleCondition: rule.name,
        dueDate: dueDate(req.priority),
      });
    });
  }

  /**
   * The named person for the role, else someone holding it, else an admin. The
   * requester only approves their own request when there is nobody else.
   */
  private approverFor(
    rule: ApprovalRule,
    req: JobRequisition,
    department: Department,
    unit: BusinessUnit,
    team: User[],
  ): User {
    const named = {
      [ApproverRole.HRBP]: unit.hrbpUserId,
      [ApproverRole.DEPT_HEAD]: department.headUserId,
      [ApproverRole.HIRING_MANAGER]: req.hiringManagerId,
      [ApproverRole.CUSTOM]: rule.specificUserId,
    }[rule.approverRole as string];
    const candidates = [
      team.find((u) => u.id === named),
      ...team.filter((u) => u.approvalRoles?.includes(rule.approverRole)),
      team.find((u) => u.id === rule.fallbackUserId),
      ...team.filter((u) => u.role === UserRole.ADMIN),
    ].filter(Boolean);
    const approver = candidates.find((u) => u.id !== req.createdBy) || candidates[0];
    if (!approver) throw new BadRequestException('Nobody in your company can approve this yet');
    return approver;
  }

  /** Starts a new round. Returns the number of levels, 0 when no approval is needed. */
  async start(manager: EntityManager, req: JobRequisition): Promise<number> {
    const plan = await this.plan(manager, req);
    if (!plan.length) return 0;
    const last = await manager.maximum(ApprovalTransaction, 'round', { requisitionId: req.id });
    await manager.save(plan.map((step) => ({ ...step, round: (last || 0) + 1 })).map((step) => manager.create(ApprovalTransaction, step)));
    await this.activate(manager, req, 1);
    return Math.max(...plan.map((step) => step.approvalLevel));
  }

  /** An approver's time only starts counting once it is their turn. */
  private async activate(manager: EntityManager, req: JobRequisition, level: number) {
    await manager.update(
      ApprovalTransaction,
      { requisitionId: req.id, approvalLevel: level, status: ApprovalStatus.PENDING },
      { activatedAt: new Date(), dueDate: dueDate(req.priority) },
    );
  }

  // ---- Deciding -------------------------------------------------------------------

  async currentStep(
    manager: EntityManager,
    req: JobRequisition,
    userId: string,
  ): Promise<ApprovalTransaction> {
    const step = await manager.findOneBy(ApprovalTransaction, {
      requisitionId: req.id,
      approvalLevel: req.currentApprovalLevel,
      approverUserId: userId,
      status: ApprovalStatus.PENDING,
    });
    if (!step) throw new ForbiddenException('This requisition is not waiting for your approval');
    return step;
  }

  /** Returns the level now waiting, or null when everyone has approved. */
  async approve(
    manager: EntityManager,
    req: JobRequisition,
    step: ApprovalTransaction,
    comments?: string,
  ): Promise<number | null> {
    await this.close(manager, step, ApprovalStatus.APPROVED, ApprovalDecision.APPROVE, comments);
    const waiting = await manager.find(ApprovalTransaction, {
      where: { requisitionId: req.id, status: ApprovalStatus.PENDING },
      order: { approvalLevel: 'ASC' },
    });
    while (waiting.length) {
      const level = waiting[0].approvalLevel;
      const own = waiting.findIndex(
        (s) => s.approvalLevel === level && s.approverUserId === step.approverUserId,
      );
      // Someone who holds two steps in a row does not have to say yes twice.
      if (own >= 0) {
        const [same] = waiting.splice(own, 1);
        await this.close(
          manager,
          same,
          ApprovalStatus.APPROVED,
          ApprovalDecision.APPROVE,
          `Approved together with level ${step.approvalLevel}`,
        );
        continue;
      }
      if (level !== req.currentApprovalLevel) await this.activate(manager, req, level);
      return level;
    }
    return null;
  }

  async refuse(
    manager: EntityManager,
    req: JobRequisition,
    step: ApprovalTransaction,
    decision: ApprovalDecision.REJECT | ApprovalDecision.SEND_BACK,
    comments: string,
  ): Promise<void> {
    await this.close(manager, step, ApprovalStatus.REJECTED, decision, comments);
    await this.skipPending(manager, req.id);
  }

  async skipPending(manager: EntityManager, requisitionId: string): Promise<void> {
    await manager.update(
      ApprovalTransaction,
      { requisitionId, status: ApprovalStatus.PENDING },
      { status: ApprovalStatus.SKIPPED },
    );
  }

  async delegate(
    manager: EntityManager,
    req: JobRequisition,
    step: ApprovalTransaction,
    delegateTo: string,
    comments?: string,
  ): Promise<User> {
    const colleague = await manager.findOneBy(User, {
      id: delegateTo,
      tenantId: req.tenantId,
      isActive: true,
    });
    if (!colleague) throw new BadRequestException('Choose an active colleague to delegate to');
    if (colleague.id === step.approverUserId || colleague.id === req.createdBy) {
      throw new BadRequestException('Choose someone other than yourself and the requester');
    }
    await this.close(manager, step, ApprovalStatus.DELEGATED, ApprovalDecision.DELEGATE, comments);
    await manager.save(
      manager.create(ApprovalTransaction, {
        tenantId: step.tenantId,
        requisitionId: step.requisitionId,
        round: step.round,
        approvalLevel: step.approvalLevel,
        approverRole: step.approverRole,
        triggeredByRuleId: step.triggeredByRuleId,
        ruleCondition: step.ruleCondition,
        approverUserId: colleague.id,
        approverName: fullName(colleague),
        approverEmail: colleague.email,
        delegatedFromUserId: step.approverUserId,
        delegationReason: comments,
        activatedAt: new Date(),
        // Passing it on does not buy more time than a fresh deadline would.
        dueDate: dueDate(req.priority),
      }),
    );
    return colleague;
  }

  private async close(
    manager: EntityManager,
    step: ApprovalTransaction,
    status: ApprovalStatus,
    decision: ApprovalDecision,
    comments?: string,
  ) {
    await manager.update(ApprovalTransaction, step.id, {
      status,
      decision,
      comments: comments || null,
      respondedAt: new Date(),
      slaStatus: slaStatus(step),
    });
  }

  // ---- Queue ------------------------------------------------------------------------

  async queue(tenantId: string, userId: string) {
    const steps = await this.dataSource
      .createQueryBuilder(ApprovalTransaction, 'approval')
      .innerJoinAndSelect('approval.requisition', 'req')
      .leftJoinAndSelect('req.department', 'department')
      .leftJoinAndSelect('req.location', 'location')
      .leftJoinAndSelect('req.jobGrade', 'jobGrade')
      .where('approval.tenantId = :tenantId', { tenantId })
      .andWhere('approval.approverUserId = :userId', { userId })
      .andWhere('approval.status = :pending', { pending: ApprovalStatus.PENDING })
      .andWhere('approval.approvalLevel = req.currentApprovalLevel')
      .andWhere('req.status = :waiting', { waiting: RequisitionStatus.PENDING_APPROVAL })
      .orderBy('approval.dueDate', 'ASC')
      .getMany();
    return steps.map(({ requisition, ...approval }) => ({
      requisition,
      approval,
      slaStatus: slaStatus(approval as ApprovalTransaction),
    }));
  }

  history(tenantId: string, userId: string): Promise<ApprovalTransaction[]> {
    return this.dataSource.manager.find(ApprovalTransaction, {
      where: {
        tenantId,
        approverUserId: userId,
        status: In([ApprovalStatus.APPROVED, ApprovalStatus.REJECTED, ApprovalStatus.DELEGATED]),
      },
      relations: { requisition: true },
      order: { respondedAt: 'DESC' },
      take: 100,
    });
  }

  async overdueCount(tenantId: string): Promise<number> {
    return this.waiting(LessThanOrEqual(new Date()), tenantId).then((steps) => steps.length);
  }

  // ---- Telling people -----------------------------------------------------------------

  async notifyApprovers(req: JobRequisition): Promise<void> {
    const steps = await this.dataSource.manager.findBy(ApprovalTransaction, {
      requisitionId: req.id,
      approvalLevel: req.currentApprovalLevel,
      status: ApprovalStatus.PENDING,
    });
    for (const step of steps) {
      await this.notify(req, step.approverUserId, step.approverEmail, {
        title: `Approval needed: ${req.requisitionNumber}`,
        body: `${req.jobTitle} is waiting for your approval until ${step.dueDate.toDateString()}.`,
      });
    }
  }

  async notify(
    req: JobRequisition,
    userId: string,
    email: string,
    { title, body }: { title: string; body: string },
  ): Promise<void> {
    const path = `/dashboard/requisitions/${req.id}`;
    try {
      await this.bell.create({
        tenantId: req.tenantId,
        userId,
        type: NotificationType.REQUISITION,
        title,
        description: body,
        link: path,
        metadata: { requisitionId: req.id },
      });
      await this.email.sendNotice(email, { title, body, path, action: 'Open requisition' });
    } catch (error) {
      this.logger.error(`Could not notify about ${req.requisitionNumber}: ${error.message}`);
    }
  }

  // ---- Deadlines ------------------------------------------------------------------------

  /** Reminds approvers at 75% of their time and escalates once it has run out. */
  async checkDeadlines(): Promise<void> {
    const now = new Date();
    for (const step of await this.waiting()) {
      const req = step.requisition;
      if (now >= step.dueDate) {
        if (!(await this.claim(step.id, { escalated: false }, { escalated: true, escalatedAt: now, slaStatus: SLAStatus.OVERDUE }))) continue;
        await this.escalate(req, step);
      } else if (now.getTime() >= warnAt(step)) {
        if (!(await this.claim(step.id, { reminderSent: false }, { reminderSent: true, reminderSentAt: now, slaStatus: SLAStatus.WARNING }))) continue;
        await this.notify(req, step.approverUserId, step.approverEmail, {
          title: `Reminder: ${req.requisitionNumber} needs your approval`,
          body: `${req.jobTitle} is due on ${step.dueDate.toDateString()}.`,
        });
      }
    }
  }

  private async escalate(req: JobRequisition, step: ApprovalTransaction) {
    const { manager } = this.dataSource;
    const department = await manager.findOneByOrFail(Department, { id: req.departmentId });
    const unit = await manager.findOneByOrFail(BusinessUnit, { id: department.businessUnitId });
    const head =
      unit.headUserId &&
      unit.headUserId !== step.approverUserId &&
      (await manager.findOneBy(User, { id: unit.headUserId, isActive: true }));
    const people = head
      ? [head]
      : await manager.findBy(User, { tenantId: req.tenantId, role: UserRole.ADMIN, isActive: true });
    await this.audit.record(manager, req, {
      action: AuditAction.ESCALATE,
      did: `escalated ${req.requisitionNumber}: ${step.approverName} is past the deadline`,
    });
    for (const person of people) {
      await this.notify(req, person.id, person.email, {
        title: `Overdue approval: ${req.requisitionNumber}`,
        body: `${step.approverName} has not decided on ${req.jobTitle}, due ${step.dueDate.toDateString()}.`,
      });
    }
  }

  /** True for exactly one caller, however many servers run this check. */
  private async claim(id: string, unclaimed: object, claimed: object): Promise<boolean> {
    const { affected } = await this.dataSource.manager.update(
      ApprovalTransaction,
      { id, status: ApprovalStatus.PENDING, ...unclaimed },
      claimed,
    );
    return affected === 1;
  }

  private waiting(due?: ReturnType<typeof LessThanOrEqual<Date>>, tenantId?: string) {
    return this.dataSource.manager
      .find(ApprovalTransaction, {
        where: {
          status: ApprovalStatus.PENDING,
          requisition: { status: RequisitionStatus.PENDING_APPROVAL },
          ...(due && { dueDate: due }),
          ...(tenantId && { tenantId }),
        },
        relations: { requisition: true },
      })
      .then((steps) => steps.filter((s) => s.approvalLevel === s.requisition.currentApprovalLevel));
  }
}
