import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { EmploymentType } from '../database/entities/job.entity';

export class JobFieldsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsString() department?: string;
  @IsOptional() @IsString() workModel?: string;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @IsString() salary?: string;
  @IsOptional() @IsInt() @Min(0) salaryMin?: number;
  @IsOptional() @IsInt() @Min(0) salaryMax?: number;
  @IsOptional() @IsString() @MaxLength(3) currency?: string;
  @IsOptional() @IsInt() @Min(0) experienceMinYears?: number;
  @IsOptional() @IsInt() @Min(0) experienceMaxYears?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) requirements?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
}

export class CreateJobDto extends JobFieldsDto {
  @IsOptional() @IsBoolean() generateWithAI?: boolean;
}

/** Status changes go through the post and close routes, not through an edit. */
export class UpdateJobDto extends JobFieldsDto {
  @IsOptional() title: string;
}

export class PostJobDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  channels?: string[];
}
