import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { AnyRole } from '../common/decorators/roles.decorator';
import { ApprovalWorkflowService } from './approval-workflow.service';
import { BudgetService } from './budget.service';
import {
  CreateRequisitionDto,
  DecisionDto,
  FillRequisitionDto,
  ListRequisitionsDto,
  PublishRequisitionDto,
  ReasonDto,
} from './requisitions.dto';
import { RequisitionsService } from './requisitions.service';

const changes = new ValidationPipe({
  whitelist: true,
  transform: true,
  expectedType: CreateRequisitionDto,
  skipUndefinedProperties: true,
});
const ok = <T>(data: T) => ({ success: true, data });

@Controller('requisitions')
export class RequisitionsController {
  constructor(
    private readonly requisitions: RequisitionsService,
    private readonly workflow: ApprovalWorkflowService,
    private readonly budget: BudgetService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() filters: ListRequisitionsDto) {
    return { success: true, ...(await this.requisitions.list(user.tenantId, filters)) };
  }

  @Get('stats')
  async stats(@CurrentUser() user: AuthUser) {
    return ok(await this.requisitions.stats(user));
  }

  @Get('budget')
  async budgetOverview(@CurrentUser() user: AuthUser) {
    return ok(await this.budget.overview(user.tenantId));
  }

  /** Requisitions waiting for the signed-in person, most urgent first. */
  @Get('approvals/queue')
  async queue(@CurrentUser() user: AuthUser) {
    return ok(await this.workflow.queue(user.tenantId, user.userId));
  }

  @Get('approvals/history')
  async history(@CurrentUser() user: AuthUser) {
    return ok(await this.workflow.history(user.tenantId, user.userId));
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.requisitions.get(id, user));
  }

  @Get(':id/approval-preview')
  async preview(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.requisitions.previewApprovals(id, user));
  }

  @Get(':id/audit')
  async audit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.requisitions.auditTrail(id, user));
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateRequisitionDto) {
    return ok(await this.requisitions.create(user, dto));
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(changes) dto: any,
  ) {
    return ok(await this.requisitions.update(id, user, dto));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.requisitions.delete(id, user);
  }

  @Post(':id/submit')
  async submit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.requisitions.submit(id, user));
  }

  /** Anyone can be an approver, whatever their role; the workflow checks it is their turn. */
  @AnyRole()
  @Post(':id/decision')
  async decide(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecisionDto,
  ) {
    return ok(await this.requisitions.decide(id, user, dto));
  }

  @Post(':id/revise')
  async revise(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.requisitions.revise(id, user));
  }

  @Post(':id/post')
  async post(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishRequisitionDto,
  ) {
    return ok(await this.requisitions.post(id, user, dto.channels));
  }

  @Post(':id/fill')
  async fill(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FillRequisitionDto,
  ) {
    return ok(await this.requisitions.fill(id, user, dto.count));
  }

  @Post(':id/hold')
  async hold(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return ok(await this.requisitions.hold(id, user, dto.reason));
  }

  @Post(':id/resume')
  async resume(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.requisitions.resume(id, user));
  }

  @Post(':id/cancel')
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return ok(await this.requisitions.cancel(id, user, dto.reason));
  }
}
