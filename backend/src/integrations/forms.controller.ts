import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import {
  CreateFormDto,
  FormForJobDto,
  SubmissionFilterDto,
  SubmissionStatusDto,
  SubmitFormDto,
  UpdateFormDto,
} from './forms.dto';
import { RecruitmentFormsService } from './recruitment-forms.service';

@Controller('integrations/forms')
export class FormsController {
  constructor(private readonly forms: RecruitmentFormsService) {}

  // ---- Public: what an applicant uses ---------------------------------------------

  @Public()
  @Get('slug/:slug')
  getBySlug(@Param('slug') slug: string) {
    return this.forms.getPublicForm(slug);
  }

  @Public()
  @Throttle({ sustained: { ttl: 60000, limit: 10 } })
  @Post('submit')
  submit(@Body() dto: SubmitFormDto, @CurrentUser() user: AuthUser | undefined, @Req() req: Request) {
    return this.forms.submitForm({
      ...dto,
      candidateUserId: user?.type === 'candidate' ? user.userId : undefined,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  // ---- Recruiters -----------------------------------------------------------------

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.forms.getForms(user.tenantId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFormDto) {
    return this.forms.createForm({ ...dto, tenantId: user.tenantId });
  }

  @Get('template/default')
  defaultTemplate(@CurrentUser() user: AuthUser) {
    return this.forms.getOrCreateDefaultTemplate(user.tenantId);
  }

  /** The company template plus role-specific questions, attached to a job. */
  @Post('for-job')
  createForJob(@CurrentUser() user: AuthUser, @Body() dto: FormForJobDto) {
    return this.forms.createFormForJob(user.tenantId, dto.jobId, dto.extraFields, dto.overrides);
  }

  @Patch('submissions/:id/status')
  setSubmissionStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmissionStatusDto,
  ) {
    return this.forms.updateSubmissionStatus(id, user.tenantId, dto.status, dto.reviewerNotes);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.forms.requireForm(id, user.tenantId);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFormDto,
  ) {
    return this.forms.updateForm(id, user.tenantId, dto);
  }

  @Delete(':id')
  deactivate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.forms.deleteForm(id, user.tenantId);
  }

  @Get(':id/submissions')
  submissions(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filters: SubmissionFilterDto,
  ) {
    return this.forms.getSubmissions(id, user.tenantId, filters);
  }

  @Get(':id/analytics')
  analytics(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.forms.getFormAnalytics(id, user.tenantId);
  }
}
