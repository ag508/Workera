import { Type } from 'class-transformer';
import {
  IsArray,
  IsDate,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApplicationStatus } from '../database/entities/application.entity';

/** Every condition given must hold; none given means every candidate. */
export class RecipientCriteriaDto {
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsArray() @IsEnum(ApplicationStatus, { each: true }) applicationStatus?: ApplicationStatus[];
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) jobIds?: string[];
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) candidateIds?: string[];
}

export class CreateCampaignDto {
  @IsString() @IsNotEmpty() @MaxLength(200) name: string;
  @IsString() @IsNotEmpty() @MaxLength(200) subject: string;
  /** Plain text. {{firstName}}, {{lastName}} and {{companyName}} are filled in per person. */
  @IsString() @IsNotEmpty() @MaxLength(20000) textContent: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @ValidateNested() @Type(() => RecipientCriteriaDto) recipientCriteria?: RecipientCriteriaDto;
}

export class ScheduleCampaignDto {
  @Type(() => Date) @IsDate() scheduledAt: Date;
}

export class UnsubscribeDto {
  @IsString() @IsNotEmpty() token: string;
}
