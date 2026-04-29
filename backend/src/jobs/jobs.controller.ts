import { Controller, Get, Post, Put, Delete, Body, Param, Query } from '@nestjs/common';
import { JobsService } from './jobs.service';
import { AiService } from '../ai/ai.service';
import { ApplicantSearchService, ApplicantFilters } from './applicant-search.service';
import { JobStatus, Job } from '../database/entities';
import { Public } from '../auth/decorators/public.decorator';

export class CreateJobDto {
  title: string;
  description?: string;
  company?: string;
  generateWithAI?: boolean;
  tenantId?: string; // In production, from auth context
  requirements?: string[];
}

export class PostJobDto {
  channels: string[];
  tenantId?: string; // In production, from auth context
}

export class UpdateJobDto {
  title?: string;
  description?: string;
  company?: string;
  location?: string;
  type?: string;
  salary?: string;
  requirements?: string[];
  status?: string;
  tenantId?: string; // In production, from auth context
}

@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly aiService: AiService,
    private readonly applicantSearch: ApplicantSearchService,
  ) { }

  @Public()
  @Get()
  async getAllJobs(@Query('tenantId') tenantId?: string) {
    const jobs = await this.jobsService.getAllJobs(tenantId || '11111111-1111-1111-1111-111111111111');
    return {
      success: true,
      data: jobs,
    };
  }

  @Public()
  @Get(':id')
  async getJob(
    @Param('id') id: string,
    @Query('tenantId') tenantId?: string
  ) {
    const job = await this.jobsService.getJobById(id, tenantId || '11111111-1111-1111-1111-111111111111');
    return {
      success: !!job,
      data: job,
    };
  }

  @Post()
  async createJob(@Body() dto: CreateJobDto) {
    let description = dto.description;

    if (dto.generateWithAI && !description) {
      description = await this.aiService.generateJobDescription(
        dto.title,
        dto.company,
        dto.requirements,
      );
    }

    const job = await this.jobsService.createJob(
      dto.title,
      description || '',
      dto.tenantId || '11111111-1111-1111-1111-111111111111',
      dto.company,
      dto.requirements,
    );

    return {
      success: true,
      data: job,
    };
  }

  @Put(':id/post')
  async postJob(@Param('id') id: string, @Body() dto: PostJobDto) {
    const job = await this.jobsService.postJob(
      id,
      dto.tenantId || '11111111-1111-1111-1111-111111111111',
      dto.channels
    );

    return {
      success: !!job,
      data: job,
    };
  }

  @Put(':id')
  async updateJob(@Param('id') id: string, @Body() dto: UpdateJobDto) {
    const { tenantId, ...updates } = dto;

    // Cast string status to JobStatus enum if present
    const jobUpdates: Partial<Job> = { ...updates } as any;
    if (updates.status) {
      jobUpdates.status = updates.status as JobStatus;
    }

    const job = await this.jobsService.updateJob(
      id,
      tenantId || '11111111-1111-1111-1111-111111111111',
      jobUpdates
    );

    return {
      success: !!job,
      data: job,
    };
  }

  @Delete(':id')
  async deleteJob(
    @Param('id') id: string,
    @Query('tenantId') tenantId?: string
  ) {
    const success = await this.jobsService.deleteJob(
      id,
      tenantId || '11111111-1111-1111-1111-111111111111'
    );

    return {
      success,
    };
  }

  @Post(':id/duplicate')
  async duplicateJob(
    @Param('id') id: string,
    @Query('tenantId') tenantId?: string
  ) {
    const job = await this.jobsService.duplicateJob(
      id,
      tenantId || '11111111-1111-1111-1111-111111111111'
    );

    return {
      success: !!job,
      data: job,
    };
  }

  /**
   * Two-stage AI applicant search.
   * Body: { filters?, prompt?, topN?, preFilterMax? }
   */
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
    const tid = tenantId || '11111111-1111-1111-1111-111111111111';
    const result = await this.applicantSearch.search(tid, id, body || {});
    return { success: true, data: result };
  }
}
