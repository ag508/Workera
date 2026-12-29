import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDate,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ResumeUploadDto } from '../files/files.service';

export class CreateCandidateDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  @IsString() @IsNotEmpty() firstName: string;
  @IsString() lastName: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
}

export class ImportCandidateDto extends CreateCandidateDto {}

export class UpdateCandidateDto {
  @IsOptional() @IsString() @IsNotEmpty() firstName?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
  @IsOptional() @IsString() linkedin?: string;
  @IsOptional() @IsString() github?: string;
  @IsOptional() @IsString() portfolio?: string;
  @IsOptional() @IsString() summary?: string;
  @IsOptional() @IsArray() experience?: any[];
  @IsOptional() @IsArray() education?: any[];
  @IsOptional() @IsArray() @IsString({ each: true }) certifications?: string[];
  @IsOptional() @IsArray() projects?: any[];
}

export class CandidateFromResumeDto {
  @IsNotEmpty() @ValidateNested() @Type(() => ResumeUploadDto) resume: ResumeUploadDto;
}

/** One of many files. People who are known already are fine. */
export class ResumeFromFolderDto extends CandidateFromResumeDto {
  /** Adds the person to this job as well. */
  @IsOptional() @IsUUID() jobId?: string;
}

/** A file, or pasted text. */
export class UploadResumeDto {
  @IsOptional() @ValidateNested() @Type(() => ResumeUploadDto) resume?: ResumeUploadDto;
  @IsOptional() @IsString() resumeText?: string;
}

export class SearchCandidatesDto {
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsString() searchTerm?: string;
  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @IsIn(['createdAt', 'firstName', 'lastName', 'email', 'location']) sortBy?: string;
  @IsOptional() @IsIn(['ASC', 'DESC']) sortOrder?: 'ASC' | 'DESC';
  @IsOptional() @Type(() => Date) @IsDate() createdAfter?: Date;
  @IsOptional() @Type(() => Date) @IsDate() createdBefore?: Date;
}

export class AnalyzeCandidateDto {
  @IsUUID() jobId: string;
}

export class BulkImportDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  /** As sent: each row is checked by itself while importing. */
  @Transform(({ obj }) => obj.candidates)
  @IsObject({ each: true })
  candidates: object[];
}

export class CandidateIdsDto {
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(500) @IsUUID('all', { each: true }) candidateIds: string[];
}

export class BulkTagDto extends CandidateIdsDto {
  @IsArray() @ArrayNotEmpty() @IsString({ each: true }) tags: string[];
}

export class BulkEmailDto extends CandidateIdsDto {
  @IsString() @IsNotEmpty() subject: string;
  @IsString() @IsNotEmpty() message: string;
}
