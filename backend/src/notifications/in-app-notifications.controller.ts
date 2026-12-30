import { Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { AnyRole } from '../common/decorators/roles.decorator';
import { InAppNotificationsService } from './in-app-notifications.service';

export class ListNotificationsDto {
  @IsOptional()
  @Transform(({ obj }) => obj.unreadOnly === 'true')
  @IsBoolean()
  unreadOnly?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

/** The signed-in person's own notifications. */
@AnyRole()
@Controller('notifications')
export class InAppNotificationsController {
  constructor(private readonly service: InAppNotificationsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() query: ListNotificationsDto) {
    const { notifications, total, unreadCount } = await this.service.list(user.userId, query);
    return { success: true, data: notifications, total, unreadCount };
  }

  @Put('mark-all-read')
  async markAllAsRead(@CurrentUser() user: AuthUser) {
    return { success: true, count: await this.service.markAllAsRead(user.userId) };
  }

  @Put(':id/read')
  async markAsRead(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.service.markAsRead(id, user.userId);
    return { success: true };
  }

  @Delete('read')
  async deleteRead(@CurrentUser() user: AuthUser) {
    return { success: true, count: await this.service.deleteRead(user.userId) };
  }

  @Delete(':id')
  async delete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.service.delete(id, user.userId);
    return { success: true };
  }
}
