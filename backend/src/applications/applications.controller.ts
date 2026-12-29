import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  AddApplicationDto,
  BulkChangeStatusDto,
  ChangeStatusDto,
  ListApplicationsDto,
  NotesDto,
  SendOfferDto,
} from './applications.dto';
import { ApplicationsService } from './applications.service';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() filters: ListApplicationsDto) {
    return { success: true, ...(await this.applications.list(user.tenantId, filters)) };
  }

  @Post()
  async add(@CurrentUser() user: AuthUser, @Body() dto: AddApplicationDto) {
    const data = await this.applications.add(user.tenantId, dto.candidateId, dto.jobId, user);
    return { success: true, data };
  }

  @Put('bulk/status')
  async changeMany(@CurrentUser() user: AuthUser, @Body() dto: BulkChangeStatusDto) {
    const data = await this.applications.changeStatuses(
      dto.applicationIds,
      user.tenantId,
      dto.status,
      user,
    );
    return { success: true, data };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.applications.get(id, user.tenantId) };
  }

  @Put(':id/status')
  async changeStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
  ) {
    const data = await this.applications.changeStatus(id, user.tenantId, dto.status, { actor: user });
    return { success: true, data };
  }

  @Put(':id/notes')
  async setNotes(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NotesDto,
  ) {
    return { success: true, data: await this.applications.setNotes(id, user.tenantId, dto.notes) };
  }

  @Post(':id/offer')
  async sendOffer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendOfferDto,
  ) {
    return { success: true, data: await this.applications.sendOffer(id, user.tenantId, dto, user) };
  }
}
