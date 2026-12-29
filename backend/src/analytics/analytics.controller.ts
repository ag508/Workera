import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';

export class ReportQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(7) @Max(366) days?: number;
  @IsOptional() @IsUUID() jobId?: string;
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.analytics.dashboard(user.tenantId) };
  }

  @Get('report')
  async report(@CurrentUser() user: AuthUser, @Query() { days = 90, jobId }: ReportQueryDto) {
    return { success: true, data: await this.analytics.report(user.tenantId, days, jobId) };
  }
}
