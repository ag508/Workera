import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ApplicationStatus } from '../database/entities/application.entity';

export class ListApplicationsDto {
  @IsOptional() @IsUUID() jobId?: string;
  @IsOptional() @IsUUID() candidateId?: string;
  @IsOptional() @IsEnum(ApplicationStatus) status?: ApplicationStatus;
  @IsOptional() @IsString() search?: string;
  /** Where the person came from, such as `linkedin`. */
  @IsOptional() @IsString() source?: string;
  @IsOptional() @IsIn(['newest', 'match']) sort?: 'newest' | 'match';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class AddApplicationDto {
  @IsUUID() candidateId: string;
  @IsUUID() jobId: string;
}

export class ChangeStatusDto {
  @IsEnum(ApplicationStatus) status: ApplicationStatus;
}

export class BulkChangeStatusDto extends ChangeStatusDto {
  @IsArray() @ArrayNotEmpty() @IsUUID('all', { each: true }) applicationIds: string[];
}

export class NotesDto {
  @IsString() notes: string;
}

export class SendOfferDto {
  @IsString() @IsNotEmpty() compensation: string;
  @IsISO8601() startDate: string;
  @IsISO8601() responseDeadline: string;
  @IsOptional() @IsString() benefits?: string;
}

export class OfferResponseDto {
  @IsBoolean() accept: boolean;
}
