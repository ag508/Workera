import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ResumeUploadDto } from '../files/files.service';

class PortalAccountDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  /**
   * The company whose portal this is: an email has one account per company.
   * Loose, because the demo company's id (1111…) is not a strictly valid UUID.
   */
  @IsUUID('loose')
  tenantId: string;
}

export class RequestCandidateCodeDto extends PortalAccountDto {
  @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
}

export class RegisterCandidateDto extends RequestCandidateCodeDto {
  @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
  @MinLength(8) @MaxLength(72) password: string;
  @Length(6, 6) otpCode: string;
  @IsOptional() @IsString() phone?: string;
}

export class LoginCandidateDto extends PortalAccountDto {
  @IsString() @IsNotEmpty() password: string;
}

export class CandidateResetRequestDto extends PortalAccountDto {}

export class CandidateResetConfirmDto {
  @IsString() @IsNotEmpty() token: string;
  @MinLength(8) @MaxLength(72) newPassword: string;
}

export class CandidateChangePasswordDto {
  @IsString() @IsNotEmpty() currentPassword: string;
  @MinLength(8) @MaxLength(72) newPassword: string;
}

export class UpdateCandidateProfileDto {
  @IsOptional() @IsString() @IsNotEmpty() firstName?: string;
  @IsOptional() @IsString() @IsNotEmpty() lastName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() headline?: string;
  @IsOptional() @IsString() bio?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsString() linkedinUrl?: string;
  @IsOptional() @IsString() githubUrl?: string;
  @IsOptional() @IsString() portfolioUrl?: string;
  @IsOptional() @IsString() yearsOfExperience?: string;
  @IsOptional() @IsString() currentCompany?: string;
  @IsOptional() @IsString() currentTitle?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
}

export class BrowseJobsDto {
  @IsUUID('loose') tenantId: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsString() keywords?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

export class SearchJobsDto {
  @IsUUID('loose') tenantId: string;
  @IsString() @IsNotEmpty() @MaxLength(300) query: string;
}

export class RecommendedJobsDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
  @IsOptional() @IsString() location?: string;
}

export class ParseResumeDto {
  @ValidateNested() @Type(() => ResumeUploadDto) @IsNotEmpty() resume: ResumeUploadDto;
}

export class ApplyDto {
  @IsUUID() jobId: string;
  @IsObject() formData: Record<string, any>;
  @IsOptional() @IsString() coverLetter?: string;
  @IsOptional() @ValidateNested() @Type(() => ResumeUploadDto) resume?: ResumeUploadDto;
}

export class SavedJobDto {
  @IsUUID() jobId: string;
}

export class CandidateReplyDto {
  @IsString() @IsNotEmpty() content: string;
}
