import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApproverRole, RequisitionType } from '../database/entities/requisitions';

const OPERATORS = ['gt', 'gte', 'lt', 'lte', 'eq'] as const;
type Operator = (typeof OPERATORS)[number];

class NamedRecordDto {
  @IsString() @IsNotEmpty() @MaxLength(20) code: string;
  @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class BusinessUnitDto extends NamedRecordDto {
  @IsOptional() @IsUUID() headUserId?: string;
  @IsOptional() @IsUUID() hrbpUserId?: string;
}

export class DepartmentDto extends NamedRecordDto {
  @IsUUID() businessUnitId: string;
  @IsOptional() @IsUUID() headUserId?: string;
  @IsOptional() @IsUUID() defaultCostCenterId?: string;
}

export class LocationDto extends NamedRecordDto {
  @IsOptional() @IsString() @MaxLength(200) address1?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) state?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @IsOptional() @IsString() @MaxLength(100) country?: string;
  @IsOptional() @IsString() @MaxLength(100) timezone?: string;
  @IsOptional() @IsBoolean() isHeadquarters?: boolean;
  @IsOptional() @IsBoolean() isRemoteAvailable?: boolean;
}

export class CostCenterDto extends NamedRecordDto {
  @IsNumber() @Min(0) budgetAmount: number;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsInt() @Min(2000) @Max(2100) fiscalYear?: number;
}

export class JobGradeDto extends NamedRecordDto {
  @IsInt() @Min(1) @Max(50) level: number;
  @IsNumber() @Min(0) salaryMin: number;
  @IsNumber() @Min(0) salaryMax: number;
  @IsOptional() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency?: string;
}

export class RuleConditionsDto {
  @IsOptional() @IsArray() @IsEnum(RequisitionType, { each: true }) requisitionTypes?: RequisitionType[];
  @IsOptional() @IsIn(OPERATORS) salaryOperator?: Operator;
  @IsOptional() @IsNumber() salaryValue?: number;
  @IsOptional() @IsBoolean() salaryCompareToGrade?: boolean;
  @IsOptional() @IsNumber() @Min(0) salaryGradeMultiplier?: number;
  @IsOptional() @IsIn(OPERATORS) gradeLevelOperator?: Operator;
  @IsOptional() @IsInt() gradeLevel?: number;
  @IsOptional() @IsIn(OPERATORS) headcountOperator?: Operator;
  @IsOptional() @IsInt() headcountValue?: number;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) departmentIds?: string[];
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) costCenterIds?: string[];
}

export const RULE_CONDITIONS = {
  ALL: [],
  REQUISITION_TYPE: ['requisitionTypes'],
  SALARY_THRESHOLD: ['salaryOperator'],
  GRADE_LEVEL: ['gradeLevelOperator', 'gradeLevel'],
  HEADCOUNT: ['headcountOperator', 'headcountValue'],
  DEPARTMENT: ['departmentIds'],
  COST_CENTER: ['costCenterIds'],
} as const;

export class ApprovalRuleDto extends NamedRecordDto {
  @IsIn(Object.keys(RULE_CONDITIONS)) conditionType: keyof typeof RULE_CONDITIONS;
  @IsOptional() @ValidateNested() @Type(() => RuleConditionsDto) conditions?: RuleConditionsDto;
  @IsEnum(ApproverRole) approverRole: ApproverRole;
  @IsInt() @Min(1) @Max(10) approvalLevel: number;
  @IsOptional() @IsUUID() specificUserId?: string;
  @IsOptional() @IsUUID() fallbackUserId?: string;
}
