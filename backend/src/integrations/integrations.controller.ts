import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Matches, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { ConnectionsService, Provider } from './connections.service';
import { GoogleCalendarService } from './google-calendar.service';
import { JobFeedService } from './job-feed.service';
import { ZoomService } from './zoom.service';

export class ZoomSettingsDto {
  @IsOptional() @IsString() accountId?: string;
  @IsOptional() @IsString() clientId?: string;
  @IsOptional() @IsString() clientSecret?: string;
}

export class GoogleSettingsDto {
  @IsOptional() @IsString() clientId?: string;
  @IsOptional() @IsString() clientSecret?: string;
}

export class ConnectionSettingsDto {
  @IsOptional() @ValidateNested() @Type(() => ZoomSettingsDto) zoom?: ZoomSettingsDto;
  @IsOptional() @ValidateNested() @Type(() => GoogleSettingsDto) googleCalendar?: GoogleSettingsDto;
}

export class GoogleCompleteDto {
  @IsString() @IsNotEmpty() code: string;
  @IsString() @IsNotEmpty() state: string;
}

export class FeedQueryDto {
  @IsOptional() @Matches(/^[\w-]{1,40}$/) source?: string;
}

const PROVIDERS = { zoom: 'zoom', googleCalendar: 'googleCalendar' };

@Controller('integrations')
export class IntegrationsController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly google: GoogleCalendarService,
    private readonly zoom: ZoomService,
    private readonly feed: JobFeedService,
  ) {}

  /** For job boards. `source` marks the applications that come through this copy of the feed. */
  @Public()
  @Get('jobs/feed/:company')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  jobFeed(@Param('company') company: string, @Query() { source }: FeedQueryDto) {
    return this.feed.xml(company, source);
  }

  @Get('status')
  async status(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.connections.status(user.tenantId) };
  }

  @Roles(UserRole.ADMIN)
  @Get('settings')
  settings(@CurrentUser() user: AuthUser) {
    return this.connections.masked(user.tenantId);
  }

  @Roles(UserRole.ADMIN)
  @Post('settings')
  save(@CurrentUser() user: AuthUser, @Body() dto: ConnectionSettingsDto) {
    return this.connections.save(user.tenantId, dto);
  }

  @Roles(UserRole.ADMIN)
  @Post('zoom/test')
  @HttpCode(200)
  async testZoom(@CurrentUser() user: AuthUser) {
    try {
      await this.zoom.test(user.tenantId);
    } catch {
      throw new BadRequestException('Zoom did not accept these details');
    }
    return { success: true };
  }

  /** Where to send the browser. Google returns it to `/oauth/google` in the app. */
  @Roles(UserRole.ADMIN)
  @Post('google-calendar/connect')
  @HttpCode(200)
  async connectGoogle(@CurrentUser() user: AuthUser) {
    return { success: true, data: { url: await this.google.authorizationUrl(user) } };
  }

  @Roles(UserRole.ADMIN)
  @Post('google-calendar/complete')
  @HttpCode(200)
  async completeGoogle(@CurrentUser() user: AuthUser, @Body() { code, state }: GoogleCompleteDto) {
    await this.google.complete(user, code, state);
    return { success: true };
  }

  @Roles(UserRole.ADMIN)
  @Delete(':provider')
  async disconnect(
    @CurrentUser() user: AuthUser,
    @Param('provider', new ParseEnumPipe(PROVIDERS)) provider: Provider,
  ) {
    await this.connections.disconnect(user.tenantId, provider);
    return { success: true };
  }
}
