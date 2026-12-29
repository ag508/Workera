import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { AuditAction } from '../database/entities/audit-log.entity';
import { AuditService } from './audit.service';

export class ListAuditDto {
  @IsOptional() @IsEnum(AuditAction) action?: AuditAction;
  @IsOptional() @IsString() entityType?: string;
  @IsOptional() @IsString() entityId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @IsOptional() @Type(() => Date) @IsDate() to?: Date;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class PurgeAuditDto {
  // Shorter would let someone remove the traces of what they just did.
  @IsInt() @Min(365) retentionDays: number;
}

@Roles(UserRole.ADMIN)
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() filters: ListAuditDto) {
    return { success: true, ...(await this.audit.list(user.tenantId, filters)) };
  }

  @Post('purge')
  async purge(@CurrentUser() user: AuthUser, @Body() { retentionDays }: PurgeAuditDto) {
    return { success: true, count: await this.audit.purge(user.tenantId, retentionDays) };
  }
}
