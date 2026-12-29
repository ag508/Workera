import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { DataSource, EntityManager, EntityTarget } from 'typeorm';
import {
  ApprovalRule,
  ApproverRole,
  BusinessUnit,
  CostCenter,
  Department,
  JobGrade,
  Location,
} from '../database/entities/requisitions';
import { User } from '../database/entities/user.entity';
import { createOrganizationDefaults } from './organization.defaults';
import { RULE_CONDITIONS } from './organization.dto';

export interface OrganizationKind {
  entity: EntityTarget<any>;
  label: string;
  order: Record<string, 'ASC' | 'DESC'>;
  /** Columns that must point at a record of the same company. */
  references?: Record<string, EntityTarget<any>>;
  /** Fills derived columns and rejects contradictions, on the complete record. */
  check?: (record: any) => void;
}

const byName = { name: 'ASC' } as const;

export const KINDS = {
  businessUnits: {
    entity: BusinessUnit,
    label: 'business unit',
    order: byName,
    references: { headUserId: User, hrbpUserId: User },
  },
  departments: {
    entity: Department,
    label: 'department',
    order: byName,
    references: {
      businessUnitId: BusinessUnit,
      headUserId: User,
      defaultCostCenterId: CostCenter,
    },
  },
  locations: { entity: Location, label: 'location', order: byName },
  costCenters: {
    entity: CostCenter,
    label: 'cost center',
    order: byName,
    references: { departmentId: Department },
    check: (record: CostCenter) => {
      record.fiscalYear ??= new Date().getFullYear();
      const committed = (record.usedAmount || 0) + (record.reservedAmount || 0);
      if (record.budgetAmount < committed) {
        throw new BadRequestException(`The budget cannot be below the ${committed} already committed`);
      }
    },
  },
  jobGrades: {
    entity: JobGrade,
    label: 'job grade',
    order: { level: 'ASC' },
    check: (record: JobGrade) => {
      if (record.salaryMin > record.salaryMax) {
        throw new BadRequestException('The minimum salary cannot be above the maximum');
      }
      record.salaryMid = (record.salaryMin + record.salaryMax) / 2;
    },
  },
  approvalRules: {
    entity: ApprovalRule,
    label: 'approval rule',
    order: { approvalLevel: 'ASC', code: 'ASC' },
    references: { specificUserId: User, fallbackUserId: User },
    check: (record: ApprovalRule) => {
      const conditions: any = record.conditions || {};
      const missing = RULE_CONDITIONS[record.conditionType as keyof typeof RULE_CONDITIONS].filter(
        (key) => conditions[key] === undefined || conditions[key]?.length === 0,
      );
      if (missing.length) {
        throw new BadRequestException(`This condition also needs: ${missing.join(', ')}`);
      }
      if (
        record.conditionType === 'SALARY_THRESHOLD' &&
        !conditions.salaryCompareToGrade &&
        conditions.salaryValue === undefined
      ) {
        throw new BadRequestException('Give a salary amount or compare with the grade');
      }
      if (record.approverRole === ApproverRole.CUSTOM && !record.specificUserId) {
        throw new BadRequestException('Choose the person who approves');
      }
    },
  },
} satisfies Record<string, OrganizationKind>;

/** Reference data behind requisitions. Every kind behaves the same, so there is one implementation. */
@Injectable()
export class OrganizationService implements OnApplicationBootstrap {
  constructor(private readonly dataSource: DataSource) {}

  /** Companies that registered before requisitions existed get the same starting point. */
  async onApplicationBootstrap() {
    const tenants: { id: string; name: string }[] = await this.dataSource.query(
      `SELECT t.id, t.name FROM tenants t
        WHERE NOT EXISTS (SELECT 1 FROM business_units b WHERE b.tenant_id::text = t.id::text)`,
    );
    for (const { id, name } of tenants) {
      await this.dataSource.transaction((manager) => createOrganizationDefaults(manager, id, name));
    }
  }

  list(kind: OrganizationKind, tenantId: string): Promise<any[]> {
    return this.dataSource.manager.find(kind.entity, { where: { tenantId }, order: kind.order });
  }

  create(kind: OrganizationKind, tenantId: string, userId: string, fields: object): Promise<any> {
    const { manager } = this.dataSource;
    // Only approval rules have a createdBy column; the others ignore it.
    const record = manager.create(kind.entity, { ...fields, tenantId, createdBy: userId });
    return this.save(manager, kind, tenantId, record);
  }

  update(kind: OrganizationKind, tenantId: string, id: string, fields: object): Promise<any> {
    return this.dataSource.transaction(async (manager) => {
      const record = await manager.findOne(kind.entity, {
        where: { id, tenantId },
        // Budgets change while people hire, so an edit must not write back stale totals.
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) throw new NotFoundException(`This ${kind.label} was not found`);
      Object.assign(record, fields);
      return this.save(manager, kind, tenantId, record);
    });
  }

  async remove(kind: OrganizationKind, tenantId: string, id: string): Promise<void> {
    try {
      const { affected } = await this.dataSource.manager.delete(kind.entity, { id, tenantId });
      if (!affected) throw new NotFoundException(`This ${kind.label} was not found`);
    } catch (error) {
      if (error.code === '23503') {
        throw new ConflictException(`This ${kind.label} is in use. Deactivate it instead.`);
      }
      throw error;
    }
  }

  private async save(manager: EntityManager, kind: OrganizationKind, tenantId: string, record: any) {
    for (const [column, target] of Object.entries(kind.references || {})) {
      const id = record[column];
      if (id && !(await manager.existsBy(target, { id, tenantId }))) {
        throw new BadRequestException(`${column} does not match anyone or anything in your company`);
      }
    }
    kind.check?.(record);
    try {
      const { id } = await manager.save(record);
      return await manager.findOneBy(kind.entity, { id });
    } catch (error) {
      if (error.code === '23505') {
        throw new ConflictException(`Another ${kind.label} already uses the code ${record.code}`);
      }
      throw error;
    }
  }
}
