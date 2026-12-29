import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ApprovalDecision,
  EmploymentType,
  RequisitionPriority,
  RequisitionStatus,
  RequisitionType,
  WorkModel,
} from '../database/entities/requisitions';

const AsArray = () =>
  Transform(({ value }) =>
    value === undefined ? undefined : (Array.isArray(value) ? value : String(value).split(',')).filter(Boolean),
  );

export class CreateRequisitionDto {
  @IsString() @IsNotEmpty() @MaxLength(200) jobTitle: string;
  @IsUUID() departmentId: string;
  @IsUUID() locationId: string;
  @IsUUID() jobGradeId: string;
  @IsUUID() costCenterId: string;
  @IsUUID() hiringManagerId: string;
  @IsNumber() @Min(0) salaryMin: number;
  @IsNumber() @Min(1) salaryMax: number;
  @IsDateString() targetStartDate: string;

  @IsOptional() @IsUUID() recruiterId?: string;
  @IsOptional() @IsEnum(RequisitionType) requisitionType?: RequisitionType;
  @IsOptional() @IsEnum(RequisitionPriority) priority?: RequisitionPriority;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @IsEnum(WorkModel) workModel?: WorkModel;
  @IsOptional() @IsInt() @Min(1) @Max(100) headcount?: number;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsDateString() targetFillDate?: string;
  @IsOptional() @IsString() @MaxLength(50) jobCode?: string;
  @IsOptional() @IsString() @MaxLength(100) jobFamily?: string;
  @IsOptional() @IsString() jobDescription?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) skills?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) qualifications?: string[];
  @IsOptional() @IsString() @MaxLength(200) replacementEmployeeName?: string;
  @IsOptional() @IsString() replacementReason?: string;
  @IsOptional() @IsNumber() @Min(0) signOnBonus?: number;
  @IsOptional() @IsInt() @Min(0) equityShares?: number;
  @IsOptional() @IsBoolean() relocationAssistance?: boolean;
  @IsOptional() @IsString() justification?: string;
  @IsOptional() @IsString() @MaxLength(2000) internalNotes?: string;
}

export class ListRequisitionsDto {
  @IsOptional() @AsArray() @IsEnum(RequisitionStatus, { each: true }) status?: RequisitionStatus[];
  @IsOptional() @AsArray() @IsEnum(RequisitionPriority, { each: true }) priority?: RequisitionPriority[];
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() locationId?: string;
  @IsOptional() @IsUUID() hiringManagerId?: string;
  @IsOptional() @IsUUID() recruiterId?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Date) @IsDate() createdAfter?: Date;
  @IsOptional() @Type(() => Date) @IsDate() createdBefore?: Date;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class DecisionDto {
  @IsEnum(ApprovalDecision) decision: ApprovalDecision;
  @IsOptional() @IsString() @MaxLength(2000) comments?: string;
  @IsOptional() @IsUUID() delegateTo?: string;
}

export class ReasonDto {
  @IsString() @IsNotEmpty() @MaxLength(2000) reason: string;
}

export class PublishRequisitionDto {
  @IsOptional() @IsArray() @IsString({ each: true }) channels?: string[];
}

export class FillRequisitionDto {
  @IsOptional() @IsInt() @Min(1) @Max(100) count?: number;
}
