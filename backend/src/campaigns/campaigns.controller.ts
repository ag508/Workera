import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  ValidationPipe,
} from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import {
  CreateCampaignDto,
  RecipientCriteriaDto,
  ScheduleCampaignDto,
  UnsubscribeDto,
} from './campaigns.dto';
import { CampaignsService } from './campaigns.service';

const changes = new ValidationPipe({
  whitelist: true,
  transform: true,
  expectedType: CreateCampaignDto,
  skipUndefinedProperties: true,
});
const ok = <T>(data: T) => ({ success: true, data });

@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return ok(await this.campaigns.list(user.tenantId));
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateCampaignDto) {
    return ok(await this.campaigns.create(user, dto));
  }

  /** How many people a set of conditions reaches, before anything is sent. */
  @Post('audience')
  async audience(@CurrentUser() user: AuthUser, @Body() criteria: RecipientCriteriaDto) {
    return ok(await this.campaigns.audience(user.tenantId, criteria));
  }

  @Public()
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(@Body() dto: UnsubscribeDto) {
    await this.campaigns.unsubscribe(dto.token);
    return { success: true };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.campaigns.get(id, user.tenantId));
  }

  @Get(':id/recipients')
  async recipients(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.campaigns.recipientList(id, user.tenantId));
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(changes) dto: any,
  ) {
    return ok(await this.campaigns.update(id, user.tenantId, dto));
  }

  @Post(':id/schedule')
  async schedule(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScheduleCampaignDto,
  ) {
    return ok(await this.campaigns.schedule(id, user.tenantId, dto.scheduledAt));
  }

  /** Starts sending and returns; follow `status` and the counts for progress. */
  @Post(':id/send')
  async send(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.campaigns.send(id, user.tenantId));
  }

  @Post(':id/pause')
  async pause(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.campaigns.pause(id, user.tenantId));
  }

  @Post(':id/resume')
  async resume(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.campaigns.resume(id, user.tenantId));
  }

  @Post(':id/cancel')
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.campaigns.cancel(id, user.tenantId));
  }

  @Delete(':id')
  async delete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.campaigns.delete(id, user.tenantId);
    return { success: true };
  }
}
