import { AnyRole } from '../common/decorators/roles.decorator';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsTimeZone,
  IsUrl,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { InterviewStatus, InterviewType } from '../database/entities';
import { VideoPlatform } from '../integrations/meetings.service';
import { InterviewsService } from './interviews.service';

const WebLink = () => IsUrl({ protocols: ['http', 'https'], require_protocol: true });

export class InterviewDetailsDto {
  @IsOptional() @WebLink() meetingLink?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ScheduleInterviewDto extends InterviewDetailsDto {
  @IsUUID() applicationId: string;
  @IsEnum(InterviewType) type: InterviewType;
  @IsISO8601() scheduledAt: string;
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsIn(['zoom', 'teams', 'webex', 'google_meet', 'in_person']) videoPlatform?: VideoPlatform;
  @IsOptional() @IsUUID() interviewerId?: string;
  @IsOptional() @IsTimeZone() timezone?: string;
}

export class UpdateInterviewStatusDto {
  @IsEnum(InterviewStatus) status: InterviewStatus;
}

export class RescheduleInterviewDto {
  @IsISO8601() newTime: string;
}

export class SubmitFeedbackDto {
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) strengths?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) concerns?: string[];
  @IsOptional() @IsString() recommendation?: string;
  @IsOptional() @IsString() comments?: string;
}

@Controller('interviews')
export class InterviewsController {
  constructor(private readonly interviews: InterviewsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.interviews.getAllInterviews(user.tenantId);
  }

  @Post()
  async schedule(@CurrentUser() user: AuthUser, @Body() dto: ScheduleInterviewDto) {
    const { interview, warning } = await this.interviews.schedule(
      { ...dto, scheduledAt: new Date(dto.scheduledAt) },
      user,
    );
    return { success: true, data: interview, warning };
  }

  @Get('upcoming')
  async upcoming(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.interviews.getUpcomingInterviews(user.tenantId) };
  }

  @Get('application/:applicationId')
  async forApplication(
    @CurrentUser() user: AuthUser,
    @Param('applicationId', ParseUUIDPipe) id: string,
  ) {
    const data = await this.interviews.getInterviewsByApplication(id, user.tenantId);
    return { success: true, data };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.interviews.require(id, user.tenantId) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InterviewDetailsDto,
  ) {
    return { success: true, data: await this.interviews.updateDetails(id, dto, user) };
  }

  @Put(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInterviewStatusDto,
  ) {
    return { success: true, data: await this.interviews.updateStatus(id, dto.status, user) };
  }

  @Put(':id/reschedule')
  async reschedule(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleInterviewDto,
  ) {
    const data = await this.interviews.reschedule(id, new Date(dto.newTime), user);
    return { success: true, data };
  }

  // An interviewer may well be a viewer.
  @AnyRole()
  @Put(':id/feedback')
  async feedback(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitFeedbackDto,
  ) {
    return { success: true, data: await this.interviews.submitFeedback(id, dto, user) };
  }

  @HttpCode(200)
  @Post(':id/send-reminder')
  async remind(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: await this.interviews.sendReminder(id, user.tenantId) };
  }
}
