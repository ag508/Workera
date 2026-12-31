import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { EmploymentType as JobEmploymentType, Job, JobStatus } from '../database/entities/job.entity';
import {
  ApprovalDecision,
  ApprovalTransaction,
  AuditAction,
  CostCenter,
  Department,
  EmploymentType,
  HiringTeamMember,
  HiringTeamRole,
  JobGrade,
  JobRequisition,
  Location,
  RequisitionPriority,
  RequisitionStatus,
  RequisitionType,
} from '../database/entities/requisitions';
import { User, UserRole } from '../database/entities/user.entity';
import { JobsService } from '../jobs/jobs.service';
import { ApprovalWorkflowService, slaStatus } from './approval-workflow.service';
import { BudgetService } from './budget.service';
import { HeadcountService } from './headcount.service';
import { RequisitionAuditService } from './requisition-audit.service';
import { CreateRequisitionDto, DecisionDto, ListRequisitionsDto } from './requisitions.dto';

const S = RequisitionStatus;
const MIN_LEAD_DAYS = 14;
const MIN_JUSTIFICATION = 100;

/** What can be done from each status. The interface shows exactly these actions. */
const ACTIONS = {
  submit: [S.DRAFT, S.REJECTED],
  revise: [S.PENDING_APPROVAL, S.APPROVED],
  post: [S.APPROVED],
  fill: [S.POSTED, S.ACTIVE_HIRING],
  hold: [S.APPROVED, S.POSTED, S.ACTIVE_HIRING],
  resume: [S.ON_HOLD],
  cancel: [S.DRAFT, S.REJECTED, S.PENDING_APPROVAL, S.APPROVED, S.POSTED, S.ACTIVE_HIRING, S.ON_HOLD],
};
type Action = keyof typeof ACTIONS;

/** Changing these after submission means approving again (requirements, section 8.2). */
const APPROVED_TERMS = [
  'jobTitle',
  'requisitionType',
  'departmentId',
  'locationId',
  'jobGradeId',
  'costCenterId',
  'salaryMin',
  'salaryMax',
  'currency',
  'headcount',
  'signOnBonus',
  'equityShares',
];

const JOB_EMPLOYMENT: Record<EmploymentType, JobEmploymentType> = {
  [EmploymentType.FULL_TIME]: JobEmploymentType.FULL_TIME,
  [EmploymentType.PART_TIME]: JobEmploymentType.PART_TIME,
  [EmploymentType.CONTRACT]: JobEmploymentType.CONTRACT,
  [EmploymentType.FREELANCE]: JobEmploymentType.CONTRACT,
  [EmploymentType.TEMPORARY]: JobEmploymentType.TEMPORARY,
  [EmploymentType.INTERN]: JobEmploymentType.INTERN,
};

const words = (status: string) => status.toLowerCase().replace(/_/g, ' ');
const fullName = (user: User) => `${user.firstName} ${user.lastName}`.trim();

@Injectable()
export class RequisitionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly workflow: ApprovalWorkflowService,
    private readonly budget: BudgetService,
    private readonly headcount: HeadcountService,
    private readonly audit: RequisitionAuditService,
    private readonly jobs: JobsService,
  ) {}

  // ---- Reading ------------------------------------------------------------------

  async list(tenantId: string, filters: ListRequisitionsDto) {
    const { page = 1, limit = 20 } = filters;
    const query = this.dataSource
      .createQueryBuilder(JobRequisition, 'req')
      .leftJoinAndSelect('req.department', 'department')
      .leftJoinAndSelect('req.location', 'location')
      .leftJoinAndSelect('req.jobGrade', 'jobGrade')
      .where('req.tenantId = :tenantId', { tenantId });
    if (filters.status?.length) query.andWhere('req.status IN (:...status)', filters);
    if (filters.priority?.length) query.andWhere('req.priority IN (:...priority)', filters);
    for (const key of ['departmentId', 'locationId', 'hiringManagerId', 'recruiterId'] as const) {
      if (filters[key]) query.andWhere(`req.${key} = :${key}`, filters);
    }
    if (filters.createdAfter) query.andWhere('req.createdAt >= :createdAfter', filters);
    if (filters.createdBefore) query.andWhere('req.createdAt <= :createdBefore', filters);
    if (filters.search) {
      query.andWhere('(req.jobTitle ILIKE :like OR req.requisitionNumber ILIKE :like)', {
        like: `%${filters.search}%`,
      });
    }
    const [data, total] = await query
      .orderBy('req.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async get(id: string, user: AuthUser) {
    const { manager } = this.dataSource;
    const requisition = await manager.findOne(JobRequisition, {
      where: { id, tenantId: user.tenantId },
      relations: {
        department: true,
        location: true,
        businessUnit: true,
        jobGrade: true,
        costCenter: true,
        hiringTeam: true,
      },
    });
    if (!requisition) throw new NotFoundException('Requisition not found');
    const [steps, job] = await Promise.all([
      manager.find(ApprovalTransaction, {
        where: { requisitionId: id },
        order: { round: 'DESC', approvalLevel: 'ASC', createdAt: 'ASC' },
      }),
      requisition.jobId
        ? manager.findOne(Job, {
            where: { id: requisition.jobId },
            select: { id: true, title: true, status: true, applicationFormId: true, postedAt: true },
          })
        : null,
    ]);
    const all = steps.map((step) => ({ ...step, slaStatus: slaStatus(step) }));
    const round = all[0]?.round;
    const canManage = this.canManage(requisition, user);
    return {
      ...requisition,
      job,
      approvals: all.filter((step) => step.round === round),
      approvalHistory: all.filter((step) => step.round !== round),
      canManage,
      canDecide: this.mayDecide(requisition, all, user),
      actions: canManage
        ? (Object.keys(ACTIONS) as Action[]).filter((a) => ACTIONS[a].includes(requisition.status))
        : [],
    };
  }

  async auditTrail(id: string, user: AuthUser) {
    await this.require(this.dataSource.manager, id, user.tenantId);
    return this.audit.list(user.tenantId, id);
  }

  async previewApprovals(id: string, user: AuthUser) {
    const { manager } = this.dataSource;
    return this.workflow.plan(manager, await this.require(manager, id, user.tenantId));
  }

  async stats(user: AuthUser) {
    const { tenantId } = user;
    const [requisitions, overdueApprovals, queue] = await Promise.all([
      this.dataSource.manager.find(JobRequisition, {
        where: { tenantId },
        select: { id: true, status: true, priority: true, submittedAt: true, closedAt: true, headcount: true, headcountFilled: true },
      }),
      this.workflow.overdueCount(tenantId),
      this.workflow.queue(tenantId, user.userId),
    ]);
    const count = <T extends string>(values: T[], key: 'status' | 'priority') =>
      Object.fromEntries(
        values.map((v) => [v, requisitions.filter((r) => r[key] === v).length]),
      ) as Record<T, number>;
    const byStatus = count(Object.values(RequisitionStatus), 'status');
    const filled = requisitions.filter((r) => r.status === S.FILLED && r.closedAt && r.submittedAt);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const days = filled.map((r) => (r.closedAt.getTime() - r.submittedAt.getTime()) / 86400000);
    const hiring = requisitions.filter((r) => [S.POSTED, S.ACTIVE_HIRING].includes(r.status));
    return {
      total: requisitions.length,
      byStatus,
      byPriority: count(Object.values(RequisitionPriority), 'priority'),
      pendingApproval: byStatus.PENDING_APPROVAL,
      overdueApprovals,
      awaitingMe: queue.length,
      activeHiring: hiring.length,
      openPositions: hiring.reduce((sum, r) => sum + r.headcount - r.headcountFilled, 0),
      filledThisMonth: filled.filter((r) => r.closedAt >= monthStart).length,
      // Null, not zero: "filled in 0 days" would be a false claim.
      avgDaysToFill: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    };
  }

  // ---- Drafting -------------------------------------------------------------------

  async create(user: AuthUser, dto: CreateRequisitionDto) {
    const id = await this.dataSource.transaction(async (manager) => {
      const fields = await this.resolve(manager, user.tenantId, dto);
      const requisition = await manager.save(
        manager.create(JobRequisition, {
          ...fields,
          tenantId: user.tenantId,
          requisitionNumber: await this.nextNumber(manager, user.tenantId),
          createdBy: user.userId,
        }),
      );
      await this.setHiringTeam(manager, requisition, user.userId);
      await this.audit.record(manager, requisition, {
        action: AuditAction.CREATE,
        did: `created ${requisition.requisitionNumber} for ${requisition.jobTitle}`,
        userId: user.userId,
      });
      return requisition.id;
    });
    return this.get(id, user);
  }

  async update(id: string, user: AuthUser, dto: Partial<CreateRequisitionDto>) {
    await this.change(id, user, async (manager, requisition) => {
      if ([S.FILLED, S.CANCELLED, S.CLOSED].includes(requisition.status)) {
        throw new BadRequestException(`A ${words(requisition.status)} requisition cannot be edited`);
      }
      const same = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
      const changes = Object.entries(dto)
        .filter(([key, value]) => value !== undefined && !same((requisition as any)[key], value))
        .map(([field, newValue]) => ({ field, oldValue: (requisition as any)[field], newValue }));
      if (!changes.length) return;
      const terms = changes.map((c) => c.field).filter((field) => APPROVED_TERMS.includes(field));
      if (terms.length && ![S.DRAFT, S.REJECTED].includes(requisition.status)) {
        throw new BadRequestException(
          `Changing ${terms.join(', ')} needs a new approval. Take the requisition back for changes first.`,
        );
      }
      const merged = Object.assign(
        requisition,
        Object.fromEntries(changes.map((c) => [c.field, c.newValue])),
      );
      Object.assign(requisition, await this.resolve(manager, user.tenantId, merged));
      requisition.version += 1;
      requisition.updatedBy = user.userId;
      await manager.save(requisition);
      await this.setHiringTeam(manager, requisition, user.userId);
      await this.audit.record(manager, requisition, {
        action: AuditAction.UPDATE,
        did: `changed ${changes.map((c) => c.field).join(', ')}`,
        userId: user.userId,
        changes,
      });
    });
    return this.get(id, user);
  }

  async delete(id: string, user: AuthUser): Promise<void> {
    await this.change(id, user, async (manager, requisition) => {
      if (requisition.status !== S.DRAFT || requisition.submittedAt) {
        throw new ConflictException('This requisition has been submitted. Cancel it instead.');
      }
      await this.audit.record(manager, requisition, {
        action: AuditAction.DELETE,
        did: `deleted ${requisition.requisitionNumber}`,
        userId: user.userId,
      });
      await manager.delete(HiringTeamMember, { requisitionId: id });
      await manager.delete(JobRequisition, { id });
    });
  }

  // ---- Approval ---------------------------------------------------------------------

  async submit(id: string, user: AuthUser) {
    const requisition = await this.act('submit', id, user, async (manager, requisition) => {
      this.requireComplete(requisition);
      await this.resolve(manager, user.tenantId, requisition);
      await this.budget.reserve(manager, requisition, user.userId);
      const levels = await this.workflow.start(manager, requisition);
      await manager.update(JobRequisition, id, {
        status: S.PENDING_APPROVAL,
        totalApprovalLevels: levels,
        currentApprovalLevel: levels ? 1 : 0,
        submittedAt: new Date(),
        rejectedAt: null,
        rejectionReason: null,
      });
      await this.audit.record(manager, requisition, {
        action: AuditAction.SUBMIT,
        did: `submitted ${requisition.requisitionNumber} for approval`,
        userId: user.userId,
      });
      if (!levels) await this.completeApproval(manager, requisition);
    });
    if (requisition.status === S.PENDING_APPROVAL) await this.workflow.notifyApprovers(requisition);
    return this.get(id, user);
  }

  async decide(id: string, user: AuthUser, dto: DecisionDto) {
    const { decision, delegateTo } = dto;
    const comments = dto.comments?.trim();
    const refused = decision === ApprovalDecision.REJECT || decision === ApprovalDecision.SEND_BACK;
    if (refused && !comments) throw new BadRequestException('Say why, so the requester can act on it');

    await this.dataSource.transaction(async (manager) => {
      const requisition = await this.lock(manager, id, user.tenantId);
      if (requisition.status !== S.PENDING_APPROVAL) {
        throw new BadRequestException('This requisition is not waiting for approval');
      }
      const step = await this.workflow.currentStep(manager, requisition, user.userId);
      const { requisitionNumber } = requisition;
      const log = (action: AuditAction, did: string) =>
        this.audit.record(manager, requisition, {
          action,
          did: comments ? `${did}: ${comments}` : did,
          userId: user.userId,
        });

      if (decision === ApprovalDecision.APPROVE) {
        const next = await this.workflow.approve(manager, requisition, step, comments);
        await log(AuditAction.APPROVE, `approved ${requisitionNumber} at level ${step.approvalLevel}`);
        if (next) await manager.update(JobRequisition, id, { currentApprovalLevel: next });
        else await this.completeApproval(manager, requisition);
      } else if (decision === ApprovalDecision.DELEGATE) {
        if (!delegateTo) throw new BadRequestException('Choose a colleague to delegate to');
        const to = await this.workflow.delegate(manager, requisition, step, delegateTo, comments);
        await log(AuditAction.DELEGATE, `delegated ${requisitionNumber} to ${fullName(to)}`);
      } else {
        await this.workflow.refuse(manager, requisition, step, decision, comments);
        await this.budget.release(manager, requisition, comments);
        const rejected = decision === ApprovalDecision.REJECT;
        await manager.update(
          JobRequisition,
          id,
          rejected
            ? { status: S.REJECTED, rejectedAt: new Date(), rejectionReason: comments }
            : { status: S.DRAFT, currentApprovalLevel: 0 },
        );
        await log(
          rejected ? AuditAction.REJECT : AuditAction.SEND_BACK,
          `${rejected ? 'rejected' : 'sent back'} ${requisitionNumber}`,
        );
      }
    });

    const after = await this.require(this.dataSource.manager, id, user.tenantId);
    if (after.status === S.PENDING_APPROVAL) await this.workflow.notifyApprovers(after);
    else await this.tellRequester(after, decision, comments);
    return this.get(id, user);
  }

  /** The requester takes a submitted or approved requisition back to change it. */
  async revise(id: string, user: AuthUser) {
    await this.act('revise', id, user, async (manager, requisition) => {
      await this.workflow.skipPending(manager, id);
      await this.budget.release(manager, requisition, 'Taken back for changes');
      await manager.update(JobRequisition, id, {
        status: S.DRAFT,
        currentApprovalLevel: 0,
        approvedAt: null,
      });
      await this.audit.record(manager, requisition, {
        action: AuditAction.SEND_BACK,
        did: `took back ${requisition.requisitionNumber} for changes`,
        userId: user.userId,
      });
    });
    return this.get(id, user);
  }

  private async completeApproval(manager: EntityManager, requisition: JobRequisition) {
    const job = await this.draftJob(manager, requisition);
    await manager.update(JobRequisition, requisition.id, {
      status: S.APPROVED,
      approvedAt: new Date(),
      currentApprovalLevel: requisition.totalApprovalLevels,
      jobId: job.id,
    });
  }

  /** The approved terms become a draft job; a revised requisition updates the same draft. */
  private async draftJob(manager: EntityManager, req: JobRequisition): Promise<Job> {
    const [department, location, existing] = await Promise.all([
      manager.findOneByOrFail(Department, { id: req.departmentId }),
      manager.findOneByOrFail(Location, { id: req.locationId }),
      req.jobId ? manager.findOneBy(Job, { id: req.jobId }) : null,
    ]);
    const place = [location.city, location.state, location.country].filter(Boolean).join(', ');
    return manager.save(
      manager.create(Job, {
        ...(existing || { status: JobStatus.DRAFT, channels: [] }),
        tenantId: req.tenantId,
        requisitionId: req.id,
        title: req.jobTitle,
        description: req.jobDescription || '',
        requirements: req.qualifications || [],
        skills: req.skills || [],
        location: place || location.name,
        department: department.name,
        salaryMin: Math.round(req.salaryMin),
        salaryMax: Math.round(req.salaryMax),
        currency: req.currency,
        employmentType: JOB_EMPLOYMENT[req.employmentType],
        workModel: req.workModel.toLowerCase(),
      }),
    );
  }

  private async tellRequester(req: JobRequisition, decision: ApprovalDecision, comments?: string) {
    const requester = await this.dataSource.manager.findOneBy(User, { id: req.createdBy });
    if (!requester) return;
    const outcome =
      decision === ApprovalDecision.APPROVE
        ? 'approved'
        : decision === ApprovalDecision.REJECT
          ? 'rejected'
          : 'sent back for changes';
    await this.workflow.notify(req, requester.id, requester.email, {
      title: `${req.requisitionNumber} was ${outcome}`,
      body: comments ? `${req.jobTitle}: ${comments}` : `${req.jobTitle} was ${outcome}.`,
    });
  }

  // ---- After approval -----------------------------------------------------------------

  async post(id: string, user: AuthUser, channels?: string[]) {
    const requisition = await this.require(this.dataSource.manager, id, user.tenantId);
    this.requireAction('post', requisition, user);
    await this.jobs.postJob(requisition.jobId, user.tenantId, channels, user.userId);
    return this.get(id, user);
  }

  /** For people hired outside Workeon; hires from applications are counted automatically. */
  async fill(id: string, user: AuthUser, count = 1) {
    await this.act('fill', id, user, (manager) =>
      this.headcount.hired(manager, id, count, user.userId),
    );
    return this.get(id, user);
  }

  async hold(id: string, user: AuthUser, reason: string) {
    await this.act('hold', id, user, async (manager, requisition) => {
      await manager.update(JobRequisition, id, {
        status: S.ON_HOLD,
        previousStatus: requisition.status,
      });
      await this.headcount.closeJob(manager, requisition);
      await this.audit.record(manager, requisition, {
        action: AuditAction.HOLD,
        did: `put ${requisition.requisitionNumber} on hold: ${reason}`,
        userId: user.userId,
      });
    });
    return this.get(id, user);
  }

  async resume(id: string, user: AuthUser) {
    let reopen: string | null = null;
    await this.act('resume', id, user, async (manager, requisition) => {
      const status = requisition.previousStatus || S.APPROVED;
      await manager.update(JobRequisition, id, { status, previousStatus: null });
      if (status !== S.APPROVED) reopen = requisition.jobId;
      await this.audit.record(manager, requisition, {
        action: AuditAction.RESUME,
        did: `resumed ${requisition.requisitionNumber}`,
        userId: user.userId,
      });
    });
    if (reopen) {
      const job = await this.jobs.requireJob(reopen, user.tenantId);
      await this.jobs.postJob(job.id, user.tenantId, job.channels, user.userId);
    }
    return this.get(id, user);
  }

  async cancel(id: string, user: AuthUser, reason: string) {
    await this.act('cancel', id, user, async (manager, requisition) => {
      await this.workflow.skipPending(manager, id);
      await this.budget.release(manager, requisition, reason);
      await manager.update(JobRequisition, id, { status: S.CANCELLED, closedAt: new Date() });
      await this.headcount.closeJob(manager, requisition);
      await this.audit.record(manager, requisition, {
        action: AuditAction.CANCEL,
        did: `cancelled ${requisition.requisitionNumber}: ${reason}`,
        userId: user.userId,
      });
    });
    return this.get(id, user);
  }

  // ---- Rules and helpers ----------------------------------------------------------------

  /** Admins and recruiters run hiring; everyone else only manages requisitions naming them. */
  private canManage(requisition: JobRequisition, user: AuthUser): boolean {
    if (user.roles.includes(UserRole.VIEWER)) return false;
    return (
      user.roles.includes(UserRole.ADMIN) ||
      user.roles.includes(UserRole.RECRUITER) ||
      requisition.createdBy === user.userId ||
      requisition.hiringManagerId === user.userId
    );
  }

  private mayDecide(req: JobRequisition, steps: ApprovalTransaction[], user: AuthUser): boolean {
    return (
      req.status === S.PENDING_APPROVAL &&
      steps.some(
        (s) =>
          s.status === 'PENDING' &&
          s.approvalLevel === req.currentApprovalLevel &&
          s.approverUserId === user.userId,
      )
    );
  }

  private requireAction(action: Action, requisition: JobRequisition, user: AuthUser) {
    if (!this.canManage(requisition, user)) {
      throw new ForbiddenException('Only the people running this requisition can do that');
    }
    if (!ACTIONS[action].includes(requisition.status)) {
      throw new BadRequestException(
        `You cannot ${action} a requisition that is ${words(requisition.status)}`,
      );
    }
  }

  /** Runs one action with the requisition locked, so two people cannot act at once. */
  private async change(
    id: string,
    user: AuthUser,
    work: (manager: EntityManager, requisition: JobRequisition) => Promise<void>,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const requisition = await this.lock(manager, id, user.tenantId);
      if (!this.canManage(requisition, user)) {
        throw new ForbiddenException('Only the people running this requisition can change it');
      }
      await work(manager, requisition);
    });
  }

  private async act(
    action: Action,
    id: string,
    user: AuthUser,
    work: (manager: EntityManager, requisition: JobRequisition) => Promise<void>,
  ): Promise<JobRequisition> {
    await this.change(id, user, async (manager, requisition) => {
      this.requireAction(action, requisition, user);
      await work(manager, requisition);
      await manager.update(JobRequisition, id, { updatedBy: user.userId });
    });
    return this.require(this.dataSource.manager, id, user.tenantId);
  }

  private async lock(manager: EntityManager, id: string, tenantId: string) {
    const requisition = await manager.findOne(JobRequisition, {
      where: { id, tenantId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!requisition) throw new NotFoundException('Requisition not found');
    return requisition;
  }

  private async require(manager: EntityManager, id: string, tenantId: string) {
    const requisition = await manager.findOneBy(JobRequisition, { id, tenantId });
    if (!requisition) throw new NotFoundException('Requisition not found');
    return requisition;
  }

  /** Checks every reference and the salary band, and fills in what follows from them. */
  private async resolve(
    manager: EntityManager,
    tenantId: string,
    fields: Partial<JobRequisition>,
  ): Promise<Partial<JobRequisition>> {
    const active = { tenantId, isActive: true };
    const [department, location, grade, center, hiringManager, recruiter] = await Promise.all([
      manager.findOneBy(Department, { id: fields.departmentId, ...active }),
      manager.findOneBy(Location, { id: fields.locationId, ...active }),
      manager.findOneBy(JobGrade, { id: fields.jobGradeId, ...active }),
      manager.findOneBy(CostCenter, { id: fields.costCenterId, ...active }),
      manager.findOneBy(User, { id: fields.hiringManagerId, ...active }),
      fields.recruiterId ? manager.findOneBy(User, { id: fields.recruiterId, ...active }) : null,
    ]);
    const missing = Object.entries({
      department,
      location,
      'job grade': grade,
      'cost center': center,
      'hiring manager': hiringManager,
      recruiter: fields.recruiterId ? recruiter : true,
    }).filter(([, found]) => !found);
    if (missing.length) {
      throw new BadRequestException(`Choose an active ${missing.map(([what]) => what).join(', ')}`);
    }

    const currency = fields.currency || center.currency;
    if (currency !== center.currency || currency !== grade.currency) {
      throw new BadRequestException(
        `The salary, cost center (${center.currency}) and grade (${grade.currency}) must use one currency`,
      );
    }
    const { salaryMin, salaryMax } = fields;
    if (salaryMin > salaryMax) {
      throw new BadRequestException('The minimum salary cannot be above the maximum');
    }
    if (salaryMin < grade.salaryMin || salaryMax > grade.salaryMax) {
      throw new BadRequestException(
        `Grade ${grade.code} allows ${grade.salaryMin} to ${grade.salaryMax} ${currency}`,
      );
    }
    return {
      ...fields,
      currency,
      businessUnitId: department.businessUnitId,
      hiringManagerName: fullName(hiringManager),
      recruiterName: recruiter ? fullName(recruiter) : null,
      isReplacement: fields.requisitionType === RequisitionType.REPLACEMENT,
    };
  }

  private requireComplete(requisition: JobRequisition) {
    const earliest = new Date(Date.now() + MIN_LEAD_DAYS * 86400000).toISOString().slice(0, 10);
    if (requisition.targetStartDate < earliest) {
      throw new BadRequestException(`The start date must be at least ${MIN_LEAD_DAYS} days away`);
    }
    if (
      requisition.requisitionType === RequisitionType.NEW_HEADCOUNT &&
      (requisition.justification || '').trim().length < MIN_JUSTIFICATION
    ) {
      throw new BadRequestException(
        `New headcount needs a justification of at least ${MIN_JUSTIFICATION} characters`,
      );
    }
  }

  private async setHiringTeam(manager: EntityManager, req: JobRequisition, addedBy: string) {
    await manager.delete(HiringTeamMember, { requisitionId: req.id });
    const people = new Map<string, HiringTeamRole>();
    if (req.recruiterId) people.set(req.recruiterId, HiringTeamRole.RECRUITER);
    people.set(req.hiringManagerId, HiringTeamRole.HIRING_MANAGER);
    for (const [userId, role] of people) {
      const user = await manager.findOneByOrFail(User, { id: userId });
      await manager.save(
        manager.create(HiringTeamMember, {
          tenantId: req.tenantId,
          requisitionId: req.id,
          userId,
          userName: fullName(user),
          userEmail: user.email,
          role,
          isPrimary: true,
          addedBy,
        }),
      );
    }
  }

  private async nextNumber(manager: EntityManager, tenantId: string): Promise<string> {
    // One company creates numbers one at a time; the lock ends with the transaction.
    await manager.query('select pg_advisory_xact_lock(hashtext($1))', [`requisition:${tenantId}`]);
    const prefix = `REQ-${new Date().getFullYear()}-`;
    const [{ last }] = await manager.query(
      `select max(substring(requisition_number from $3::int)::int) as last
         from job_requisitions where tenant_id = $1 and requisition_number like $2`,
      [tenantId, `${prefix}%`, prefix.length + 1],
    );
    return prefix + String((last || 0) + 1).padStart(5, '0');
  }
}
