import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { MessagesService } from './messages.service';
import { AnyRole } from '../common/decorators/roles.decorator';

export class SendMessageDto {
  @IsEmail() to: string;
  @IsString() @IsNotEmpty() subject: string;
  @IsString() @IsNotEmpty() content: string;
  @IsOptional() @IsString() jobTitle?: string;
  @IsOptional() @IsBoolean() sendEmailNotification?: boolean;
}

export class ReplyMessageDto {
  @IsString() @IsNotEmpty() content: string;
  @IsOptional() @IsBoolean() sendEmailNotification?: boolean;
}

const QueryFlag = () =>
  Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value));

export class ListMessagesDto {
  @IsOptional() @QueryFlag() @IsBoolean() unread?: boolean;
  @IsOptional() @QueryFlag() @IsBoolean() starred?: boolean;
  @IsOptional() @QueryFlag() @IsBoolean() archived?: boolean;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

@AnyRole()
@Controller('messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() filters: ListMessagesDto) {
    const result = await this.messages.getMessages(user.tenantId, user.email, filters);
    return { success: true, data: result.messages, total: result.total };
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: AuthUser) {
    return { success: true, count: await this.messages.getUnreadCount(user.tenantId, user.email) };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.messages.getThread(id, user.tenantId, user.email) };
  }

  @Post()
  async send(@CurrentUser() user: AuthUser, @Body() dto: SendMessageDto) {
    return { success: true, data: await this.messages.sendMessage(user, dto) };
  }

  @Post(':id/reply')
  async reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplyMessageDto,
  ) {
    const data = await this.messages.replyToMessage(id, user, dto.content, dto.sendEmailNotification);
    return { success: true, data };
  }

  @Put('mark-all-read')
  async markAllAsRead(@CurrentUser() user: AuthUser) {
    return { success: true, count: await this.messages.markAllAsRead(user.tenantId, user.email) };
  }

  @Put(':id/read')
  async markAsRead(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.messages.markAsRead(id, user.tenantId, user.email) };
  }

  @Put(':id/star')
  async toggleStar(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.messages.toggleStar(id, user.tenantId, user.email) };
  }

  @Put(':id/archive')
  async archive(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.messages.setArchived(id, user.tenantId, user.email, true);
    return { success: true, data };
  }

  @Put(':id/unarchive')
  async unarchive(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.messages.setArchived(id, user.tenantId, user.email, false);
    return { success: true, data };
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.messages.deleteMessage(id, user.tenantId, user.email);
    return { success: true };
  }
}
