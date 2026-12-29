import { AnyRole } from '../common/decorators/roles.decorator';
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
import { JobsService } from './jobs.service';
import { AiService } from '../ai/ai.service';
import { ApplicantSearchService, ApplicantFilters } from './applicant-search.service';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateJobDto, PostJobDto, UpdateJobDto } from './jobs.dto';

@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly aiService: AiService,
    private readonly applicantSearch: ApplicantSearchService,
  ) { }

  @Get()
  async getAllJobs(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.jobsService.getAllJobs(user.tenantId) };
  }

  @Get(':id')
  async getJob(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.jobsService.requireJob(id, user.tenantId) };
  }

  @Post()
  async createJob(@CurrentUser() user: AuthUser, @Body() dto: CreateJobDto) {
    const { generateWithAI, ...fields } = dto;
    if (generateWithAI && !fields.description) {
      const { jobDescription } = await this.aiService.generateJobDescription({
        ...fields,
        jobTitle: fields.title,
      });
      fields.description = jobDescription;
    }
    return { success: true, data: await this.jobsService.createJob(user.tenantId, fields) };
  }

  /** Publish. Also reopens a closed job. */
  @Put(':id/post')
  async postJob(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PostJobDto,
  ) {
    return { success: true, data: await this.jobsService.postJob(id, user.tenantId, dto.channels) };
  }

  @Put(':id/close')
  async closeJob(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.jobsService.closeJob(id, user.tenantId) };
  }

  @Put(':id')
  async updateJob(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateJobDto,
  ) {
    return { success: true, data: await this.jobsService.updateJob(id, user.tenantId, dto) };
  }

  @Delete(':id')
  async deleteJob(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.jobsService.deleteJob(id, user.tenantId);
    return { success: true };
  }

  @Post(':id/duplicate')
  async duplicateJob(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.jobsService.duplicateJob(id, user.tenantId) };
  }

  /**
   * Two-stage AI applicant search.
   * Body: { filters?, prompt?, topN?, preFilterMax? }
   */
  @AnyRole()
  @Post(':id/applicants/ai-search')
  async aiSearchApplicants(
    @Param('id') id: string,
    @Query('tenantId') tenantId: string,
    @Body()
    body: {
      filters?: ApplicantFilters;
      prompt?: string;
      topN?: number;
      preFilterMax?: number;
    },
  ) {
    const tid = tenantId;
    const result = await this.applicantSearch.search(tid, id, body || {});
    return { success: true, data: result };
  }
}
