import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEmail, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';

export class BoardDto {
  @IsOptional() @IsBoolean() on?: boolean;
  @IsOptional() @IsBoolean() auto?: boolean;
  @IsOptional() @IsString() @MaxLength(200) token?: string;
  @IsOptional() @IsString() @MaxLength(100) channel?: string;
  @IsOptional() @IsString() @Matches(/^\d*$/, { message: 'The LinkedIn company number has digits only' }) @MaxLength(20) companyId?: string;
}

export class CountryDto {
  @IsOptional() @Matches(/^([A-Z]{2})?$/, { message: 'Choose a country' }) country?: string;
}

export class MailboxDto {
  @IsString() @IsNotEmpty() @MaxLength(200) @Matches(/^[\w.-]+$/, { message: 'Enter only the name of the mail server, such as imap.gmail.com' }) host: string;
  @IsString() @IsNotEmpty() @MaxLength(200) user: string;
  @IsString() @IsNotEmpty() @MaxLength(200) password: string;
}

export class ChannelsDto {
  @IsArray() @IsString({ each: true }) channels: string[];
}

export class AssignDto {
  @IsUUID() jobId: string;
  @IsString() @IsNotEmpty() @MaxLength(100) firstName: string;
  @IsString() @MaxLength(100) lastName: string;
  @IsEmail() email: string;
}

class SentFileDto {
  @IsString() @IsNotEmpty() @MaxLength(300) fileName: string;
  @IsString() @IsNotEmpty() data: string;
}
class SentResumeDto {
  @IsOptional() @ValidateNested() @Type(() => SentFileDto) file?: SentFileDto;
}
class SentApplicantDto {
  @IsOptional() @IsString() @MaxLength(200) fullName?: string;
  @IsOptional() @IsString() @MaxLength(100) firstName?: string;
  @IsOptional() @IsString() @MaxLength(100) lastName?: string;
  @IsOptional() @IsString() @MaxLength(200) email?: string;
  @IsOptional() @IsString() @MaxLength(60) phoneNumber?: string;
  @IsOptional() @IsString() @MaxLength(50000) coverletter?: string;
  @IsOptional() @ValidateNested() @Type(() => SentResumeDto) resume?: SentResumeDto;
}
class SentJobDto {
  @IsOptional() @IsString() @MaxLength(100) jobId?: string;
}

/** The shape Indeed introduced and Talent.com uses as well. */
export class SentApplicationDto {
  @IsString() @IsNotEmpty() @MaxLength(300) id: string;
  @ValidateNested() @Type(() => SentJobDto) job: SentJobDto;
  @ValidateNested() @Type(() => SentApplicantDto) applicant: SentApplicantDto;
  @IsOptional() @IsObject() questions?: Record<string, unknown>;
}
