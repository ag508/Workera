import { Controller, Delete, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { ActivityFeedService } from './activity-feed.service';

export class ListActivitiesDto {
  @IsOptional() @IsString() entityType?: string;
  @IsOptional() @IsString() entityId?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

export class PurgeActivitiesDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(30) daysToKeep?: number;
}

@Controller('activity-feed')
export class ActivityFeedController {
  constructor(private readonly activity: ActivityFeedService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() filters: ListActivitiesDto) {
    return this.activity.list(user.tenantId, filters);
  }

  @Roles(UserRole.ADMIN)
  @Delete('purge')
  async purge(@CurrentUser() user: AuthUser, @Query() { daysToKeep = 365 }: PurgeActivitiesDto) {
    return { success: true, count: await this.activity.purge(user.tenantId, daysToKeep) };
  }
}
