import { EntityManager } from 'typeorm';
import {
  ApprovalRule,
  ApproverRole,
  BusinessUnit,
  RequisitionType,
} from '../database/entities/requisitions';

/** The standard approval rules, section 7.1.1 of the requisition requirements. */
export const STANDARD_RULES: Partial<ApprovalRule>[] = [
  {
    code: 'R001',
    name: 'HR review',
    description: 'Every requisition',
    conditionType: 'ALL',
    approverRole: ApproverRole.HRBP,
    approvalLevel: 1,
  },
  {
    code: 'R002',
    name: 'Finance review for high salaries',
    description: 'Salary above 75% of the grade maximum',
    conditionType: 'SALARY_THRESHOLD',
    conditions: { salaryOperator: 'gt', salaryCompareToGrade: true, salaryGradeMultiplier: 0.75 },
    approverRole: ApproverRole.FINANCE,
    approvalLevel: 2,
  },
  {
    code: 'R003',
    name: 'Finance review for new headcount',
    description: 'Requisitions that add headcount',
    conditionType: 'REQUISITION_TYPE',
    conditions: { requisitionTypes: [RequisitionType.NEW_HEADCOUNT] },
    approverRole: ApproverRole.FINANCE,
    approvalLevel: 2,
  },
  {
    code: 'R004',
    name: 'Department head approval',
    description: 'Every requisition',
    conditionType: 'ALL',
    approverRole: ApproverRole.DEPT_HEAD,
    approvalLevel: 3,
  },
  {
    code: 'R005',
    name: 'Executive approval for senior grades',
    description: 'Grade level 7 and above',
    conditionType: 'GRADE_LEVEL',
    conditions: { gradeLevelOperator: 'gte', gradeLevel: 7 },
    approverRole: ApproverRole.EXECUTIVE,
    approvalLevel: 4,
  },
  {
    code: 'R006',
    name: 'Executive approval for large requests',
    description: 'Five or more hires',
    conditionType: 'HEADCOUNT',
    conditions: { headcountOperator: 'gte', headcountValue: 5 },
    approverRole: ApproverRole.EXECUTIVE,
    approvalLevel: 4,
  },
];

/** What a company needs before its first requisition. Only adds what is missing. */
export async function createOrganizationDefaults(
  manager: EntityManager,
  tenantId: string,
  companyName: string,
  userId?: string,
): Promise<void> {
  if (!(await manager.existsBy(BusinessUnit, { tenantId }))) {
    await manager.save(
      manager.create(BusinessUnit, { tenantId, code: 'MAIN', name: companyName.slice(0, 200) }),
    );
  }
  const existing = await manager.findBy(ApprovalRule, { tenantId });
  const missing = STANDARD_RULES.filter((rule) => !existing.some((e) => e.code === rule.code));
  await manager.save(
    missing.map((rule) => manager.create(ApprovalRule, { ...rule, tenantId, createdBy: userId })),
  );
}
