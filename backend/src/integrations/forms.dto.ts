import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { FormField, FormFieldType, FormSettings } from '../database/entities/application-form.entity';
import { SubmissionStatus } from '../database/entities/form-submission.entity';
import { ResumeUploadDto } from '../files/files.service';

const FIELD_TYPES: FormFieldType[] = [
  'text',
  'email',
  'phone',
  'textarea',
  'select',
  'multiselect',
  'date',
  'file',
  'checkbox',
  'radio',
  'number',
];

export class FormFieldDto implements FormField {
  @IsString() @IsNotEmpty() id: string;
  @IsString() @IsNotEmpty() label: string;
  @IsIn(FIELD_TYPES) type: FormFieldType;
  @IsBoolean() required: boolean;
  @IsOptional() @IsString() placeholder?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) options?: string[];
  @IsOptional() @IsObject() validation?: FormField['validation'];
  @IsNumber() order: number;
}

export class FormSettingsDto implements Partial<FormSettings> {
  @IsOptional() @IsBoolean() allowMultipleSubmissions?: boolean;
  @IsOptional() @IsBoolean() requireLogin?: boolean;
  @IsOptional() @IsBoolean() showOtherJobs?: boolean;
  @IsOptional() @IsBoolean() autoSendConfirmationEmail?: boolean;
  @IsOptional() @IsBoolean() collectResume?: boolean;
  @IsOptional() @IsBoolean() collectCoverLetter?: boolean;
}

export class UpdateFormDto {
  @IsOptional() @IsString() @IsNotEmpty() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() welcomeMessage?: string;
  @IsOptional() @IsString() thankYouMessage?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormFieldDto)
  fields?: FormFieldDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => FormSettingsDto)
  settings?: FormSettingsDto;
}

export class CreateFormDto extends UpdateFormDto {
  @IsString() @IsNotEmpty() title: string;
  @IsOptional() @IsUUID() jobId?: string;
}

export class FormOverridesDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() welcomeMessage?: string;
  @IsOptional() @IsString() thankYouMessage?: string;
  @IsOptional() @IsBoolean() collectResume?: boolean;
  @IsOptional() @IsBoolean() collectCoverLetter?: boolean;
}

export class FormForJobDto {
  @IsUUID() jobId: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormFieldDto)
  extraFields?: FormFieldDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => FormOverridesDto)
  overrides?: FormOverridesDto;
}

export class SubmitFormDto {
  @IsString() @IsNotEmpty() slug: string;

  /** Answers keyed by field id; checked against the form itself. */
  @IsObject() data: Record<string, any>;

  @IsOptional() @IsString() coverLetter?: string;

  /** From `?source=` in the link the applicant followed. */
  @IsOptional() @Matches(/^[\w-]{1,40}$/) source?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ResumeUploadDto)
  resume?: ResumeUploadDto;
}

export class SubmissionStatusDto {
  @IsEnum(SubmissionStatus) status: SubmissionStatus;
  @IsOptional() @IsString() reviewerNotes?: string;
}

export class SubmissionFilterDto {
  @IsOptional() @IsEnum(SubmissionStatus) status?: SubmissionStatus;
  @IsOptional() @Type(() => Date) @IsDate() startDate?: Date;
  @IsOptional() @Type(() => Date) @IsDate() endDate?: Date;
}
