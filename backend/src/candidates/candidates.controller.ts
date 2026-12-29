import { AnyRole } from '../common/decorators/roles.decorator';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  AnalyzeCandidateDto,
  BulkEmailDto,
  BulkImportDto,
  BulkTagDto,
  CandidateFromResumeDto,
  CandidateIdsDto,
  CreateCandidateDto,
  ResumeFromFolderDto,
  SearchCandidatesDto,
  UpdateCandidateDto,
  UploadResumeDto,
} from './candidates.dto';
import { CandidatesService } from './candidates.service';

/** People. Their progress on a job lives under /applications. */
@Controller('candidates')
export class CandidatesController {
  constructor(private readonly candidates: CandidatesService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.candidates.list(user.tenantId) };
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateCandidateDto) {
    return { success: true, data: await this.candidates.create(dto, user) };
  }

  @Post('from-resume')
  async createFromResume(@CurrentUser() user: AuthUser, @Body() dto: CandidateFromResumeDto) {
    return { success: true, data: await this.candidates.createFromResume(dto.resume, user) };
  }

  /** For a whole folder, one file per request. */
  @Post('from-resume/many')
  async fromFolder(@CurrentUser() user: AuthUser, @Body() dto: ResumeFromFolderDto) {
    return { success: true, data: await this.candidates.fromFolder(dto, user) };
  }

  @AnyRole()
  @Post('search')
  async search(@CurrentUser() user: AuthUser, @Body() dto: SearchCandidatesDto) {
    return { success: true, ...(await this.candidates.search(user.tenantId, dto)) };
  }

  @Post('bulk/import')
  async bulkImport(@CurrentUser() user: AuthUser, @Body() dto: BulkImportDto) {
    return { success: true, data: await this.candidates.bulkImport(dto.candidates, user) };
  }

  @Post('bulk/tag')
  async bulkTag(@CurrentUser() user: AuthUser, @Body() dto: BulkTagDto) {
    const data = await this.candidates.bulkTag(dto.candidateIds, dto.tags, user.tenantId);
    return { success: true, data };
  }

  @Post('bulk/email')
  async bulkEmail(@CurrentUser() user: AuthUser, @Body() dto: BulkEmailDto) {
    const data = await this.candidates.bulkEmail(dto.candidateIds, dto.subject, dto.message, user);
    return { success: true, data };
  }

  @Post('bulk/export')
  async bulkExport(@CurrentUser() user: AuthUser, @Body() dto: CandidateIdsDto) {
    const data = await this.candidates.bulkExport(dto.candidateIds, user.tenantId);
    return { success: true, data };
  }

  @Post('bulk/delete')
  async bulkDelete(@CurrentUser() user: AuthUser, @Body() dto: CandidateIdsDto) {
    return { success: true, data: await this.candidates.bulkDelete(dto.candidateIds, user) };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.candidates.get(id, user.tenantId) };
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCandidateDto,
  ) {
    return { success: true, data: await this.candidates.update(id, dto, user) };
  }

  @Post(':id/resume')
  async uploadResume(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UploadResumeDto,
  ) {
    return { success: true, data: await this.candidates.uploadResume(id, dto, user) };
  }

  @Post(':id/analyze')
  async analyze(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnalyzeCandidateDto,
  ) {
    const data = await this.candidates.analyze(id, dto.jobId, user.tenantId);
    return { success: true, data };
  }
}
