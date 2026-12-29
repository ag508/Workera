import { Body, Controller, Delete, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { isUUID } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { boardById } from './boards';
import { InboundService } from './inbound.service';
import { AssignDto, BoardDto, ChannelsDto, CountryDto, MailboxDto, SentApplicationDto } from './job-boards.dto';
import { JobBoardsService } from './job-boards.service';
import { MailboxService } from './mailbox.service';
import { JobBoardSettingsService } from './settings.service';

const ok = <T>(data: T) => ({ success: true, data });
const MANAGERS = [UserRole.ADMIN, UserRole.RECRUITER, UserRole.HIRING_MANAGER];

@Controller()
export class JobBoardsController {
  constructor(
    private readonly boards: JobBoardsService,
    private readonly inbound: InboundService,
    private readonly mailbox: MailboxService,
    private readonly settings: JobBoardSettingsService,
  ) {}

  // ---- For job boards and search engines -------------------------------------------------

  /** Every open job. `source` marks the applications that come through this copy of the feed. */
  @Public()
  @Get('integrations/jobs/feed/:company')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  feed(@Param('company') company: string, @Query('source') source?: string) {
    return this.boards.feed(company, undefined, String(source || 'feed').slice(0, 40));
  }

  /** The jobs chosen for one board, in the format it reads. */
  @Public()
  @Get('integrations/jobs/feed/:company/:board')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  boardFeed(@Param('company') company: string, @Param('board') board: string) {
    return this.boards.feed(company, board);
  }

  @Public()
  @Get('job-boards/sitemap')
  async sitemap() {
    return ok(await this.boards.sitemap());
  }

  /** Where a board delivers applications. The key in the address says for which company. */
  @Public()
  @Throttle({ sustained: { ttl: 60000, limit: 120 } })
  @HttpCode(200)
  @Post('job-boards/apply/:key/:board')
  async apply(@Param('key') key: string, @Param('board') board: string, @Body() dto: SentApplicationDto) {
    const tenant = /^[0-9a-f]{48}$/.test(key) && (await this.settings.byKey(key));
    if (!tenant || !boardById(board)) throw new NotFoundException();
    const { applicant, job } = dto;
    const file = applicant.resume?.file;
    const { status } = await this.inbound.receive(tenant.id, {
      board,
      externalId: `${board}:${dto.id}`,
      jobId: isUUID(job.jobId) ? job.jobId : undefined,
      person: {
        name: applicant.fullName,
        firstName: applicant.firstName,
        lastName: applicant.lastName,
        email: applicant.email,
        phone: applicant.phoneNumber,
      },
      coverLetter: applicant.coverletter,
      answers: dto.questions,
      resume: file && { fileName: file.fileName, contentBase64: file.data },
    });
    return { success: true, status };
  }

  // ---- For the company -------------------------------------------------------------------

  @Get('job-boards')
  async list(@CurrentUser() user: AuthUser) {
    return ok(await this.boards.overview(user.tenantId));
  }

  @Roles(UserRole.ADMIN)
  @Put('job-boards/country')
  async country(@CurrentUser() user: AuthUser, @Body() dto: CountryDto) {
    return ok(await this.boards.setCountry(user.tenantId, dto.country || null));
  }

  @Roles(UserRole.ADMIN)
  @Get('job-boards/mailbox')
  async mailboxStatus(@CurrentUser() user: AuthUser) {
    return ok(await this.mailbox.status(user.tenantId));
  }

  @Roles(UserRole.ADMIN)
  @Put('job-boards/mailbox')
  async connectMailbox(@CurrentUser() user: AuthUser, @Body() dto: MailboxDto) {
    return ok(await this.mailbox.connect(user.tenantId, dto));
  }

  @Roles(UserRole.ADMIN)
  @HttpCode(200)
  @Post('job-boards/mailbox/check')
  async checkMailbox(@CurrentUser() user: AuthUser) {
    return ok(await this.mailbox.check(user.tenantId));
  }

  @Roles(UserRole.ADMIN)
  @Delete('job-boards/mailbox')
  async disconnectMailbox(@CurrentUser() user: AuthUser) {
    await this.mailbox.disconnect(user.tenantId);
    return ok(null);
  }

  @Get('job-boards/jobs/:id')
  async job(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.boards.forJob(id, user.tenantId));
  }

  @Put('job-boards/jobs/:id')
  async choose(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChannelsDto) {
    return ok(await this.boards.choose(id, user.tenantId, dto.channels));
  }

  @HttpCode(200)
  @Post('job-boards/jobs/:id/retry')
  async retry(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return ok(await this.boards.retry(id, user.tenantId));
  }

  @Roles(...MANAGERS)
  @Get('job-boards/inbound')
  async waiting(@CurrentUser() user: AuthUser) {
    return ok(await this.inbound.waiting(user.tenantId));
  }

  @HttpCode(200)
  @Post('job-boards/inbound/:id/assign')
  async assign(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto) {
    return ok(await this.inbound.assign(id, user.tenantId, dto));
  }

  @Delete('job-boards/inbound/:id')
  async dismiss(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.inbound.dismiss(id, user.tenantId);
    return ok(null);
  }

  // Last, because :board would match the fixed paths above.
  @Roles(UserRole.ADMIN)
  @Put('job-boards/:board')
  async set(@CurrentUser() user: AuthUser, @Param('board') board: string, @Body() dto: BoardDto) {
    return ok(await this.boards.setBoard(user.tenantId, board, dto));
  }
}
