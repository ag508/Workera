import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CompanySize, UserRole } from '../database/entities/user.entity';
import { ApproverRole } from '../database/entities/requisitions';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const NormalizeEmail = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export class EmailDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;
}

export class LoginUserDto extends EmailDto {
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class RequestRegistrationDto extends EmailDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName: string;
}

export class VerifyOTPDto extends EmailDto {
  @Trim()
  @Length(6, 6)
  otpCode: string;
}

export class AcceptInvitationDto extends EmailDto {
  @IsString()
  @Length(64, 64)
  token: string;

  // bcrypt only reads the first 72 bytes.
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

export class RegisterUserDto extends VerifyOTPDto {
  // bcrypt only reads the first 72 bytes.
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  companyName?: string;
}

export class ResetPasswordDto extends VerifyOTPDto {
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  firstName?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  lastName?: string;

  @IsOptional()
  @Trim()
  @IsString()
  phone?: string;

  @IsOptional()
  @Trim()
  @IsString()
  jobTitle?: string;
}

export class OnboardingCompanyDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  companyName: string;

  @IsOptional()
  @Trim()
  @IsString()
  companyWebsite?: string;

  @IsOptional()
  @IsEnum(CompanySize)
  companySize?: CompanySize;

  @IsOptional()
  @Trim()
  @IsString()
  industry?: string;
}

export class InviteUserDto extends EmailDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @IsEnum(UserRole)
  role: UserRole;
}

export class UpdateMemberDto {
  @IsOptional()
  @IsArray()
  @IsIn([ApproverRole.HRBP, ApproverRole.FINANCE, ApproverRole.DEPT_HEAD, ApproverRole.EXECUTIVE], {
    each: true,
  })
  approvalRoles?: ApproverRole[];

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
