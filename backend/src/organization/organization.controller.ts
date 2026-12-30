import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Type,
  ValidationPipe,
} from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import {
  ApprovalRuleDto,
  BusinessUnitDto,
  CostCenterDto,
  DepartmentDto,
  JobGradeDto,
  LocationDto,
} from './organization.dto';
import { KINDS, OrganizationKind, OrganizationService } from './organization.service';

/** Everyone can read the lists, which fill the requisition form; admins maintain them. */
function controllerFor(path: string, kind: OrganizationKind, dto: Type<unknown>) {
  const options = { whitelist: true, transform: true, expectedType: dto };
  const whole = new ValidationPipe(options);
  const partial = new ValidationPipe({ ...options, skipUndefinedProperties: true });

  @Controller(`organization/${path}`)
  class OrganizationRecordsController {
    constructor(readonly organization: OrganizationService) {}

    @Get()
    async list(@CurrentUser() user: AuthUser) {
      return { success: true, data: await this.organization.list(kind, user.tenantId) };
    }

    @Roles(UserRole.ADMIN)
    @Post()
    async create(@CurrentUser() user: AuthUser, @Body(whole) fields: any) {
      const data = await this.organization.create(kind, user.tenantId, user.userId, fields);
      return { success: true, data };
    }

    @Roles(UserRole.ADMIN)
    @Put(':id')
    async update(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) id: string,
      @Body(partial) fields: any,
    ) {
      return { success: true, data: await this.organization.update(kind, user.tenantId, id, fields) };
    }

    @Roles(UserRole.ADMIN)
    @Delete(':id')
    async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
      await this.organization.remove(kind, user.tenantId, id);
      return { success: true };
    }
  }
  return OrganizationRecordsController;
}

export const ORGANIZATION_CONTROLLERS = [
  controllerFor('business-units', KINDS.businessUnits, BusinessUnitDto),
  controllerFor('departments', KINDS.departments, DepartmentDto),
  controllerFor('locations', KINDS.locations, LocationDto),
  controllerFor('cost-centers', KINDS.costCenters, CostCenterDto),
  controllerFor('job-grades', KINDS.jobGrades, JobGradeDto),
  controllerFor('approval-rules', KINDS.approvalRules, ApprovalRuleDto),
];
