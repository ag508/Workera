import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApplicationsService } from '../applications/applications.service';
import { OfferResponseDto } from '../applications/applications.dto';
import { CandidateOnly } from '../auth/decorators/candidate-only.decorator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { asDownload } from '../files/files.controller';
import { FilesService } from '../files/files.service';
import { MessagesService } from '../messages/messages.service';
import { CandidatePortalEnhancedService } from './candidate-portal-enhanced.service';
import {
  ApplyDto,
  BrowseJobsDto,
  CandidateChangePasswordDto,
  CandidateReplyDto,
  CandidateResetConfirmDto,
  CandidateResetRequestDto,
  LoginCandidateDto,
  ParseResumeDto,
  RecommendedJobsDto,
  RegisterCandidateDto,
  RequestCandidateCodeDto,
  SavedJobDto,
  SearchJobsDto,
  UpdateCandidateProfileDto,
} from './candidate-portal.dto';
import { CandidatePortalService } from './candidate-portal.service';
import { RecruitmentFormsService } from './recruitment-forms.service';

const PerMinute = (limit: number) => Throttle({ sustained: { ttl: 60000, limit } });

/** Everything a candidate can do. Signed-in routes act only on the caller's own records. */
@CandidateOnly()
@Controller('integrations/candidate')
export class CandidatePortalController {
  constructor(
    private readonly portal: CandidatePortalService,
    private readonly profiles: CandidatePortalEnhancedService,
    private readonly forms: RecruitmentFormsService,
    private readonly applications: ApplicationsService,
    private readonly messages: MessagesService,
    private readonly files: FilesService,
  ) {}

  // ---- Company and jobs: no sign-in needed ------------------------------------------

  @Public()
  @Get('company/:slug')
  company(@Param('slug') slug: string) {
    return this.portal.getCompany(slug);
  }

  @Public()
  @Get('jobs')
  browseJobs(@Query() dto: BrowseJobsDto) {
    return this.portal.browseJobs(dto.tenantId, dto);
  }

  @Public()
  @HttpCode(200)
  @Post('jobs/search')
  searchJobs(@Body() dto: SearchJobsDto, @CurrentUser() user?: AuthUser) {
    const candidateId = user?.type === 'candidate' ? user.userId : undefined;
    return this.profiles.searchJobsWithAI(dto.tenantId, dto.query, candidateId);
  }

  @Get('jobs/recommended')
  recommended(@CurrentUser() user: AuthUser, @Query() dto: RecommendedJobsDto) {
    return this.profiles.getJobRecommendations(user.userId, user.tenantId, dto);
  }

  @Public()
  @Get('jobs/:id')
  job(@Param('id', ParseUUIDPipe) id: string) {
    return this.portal.getJobDetails(id);
  }

  @Public()
  @Get('jobs/:id/form')
  jobForm(@Param('id', ParseUUIDPipe) id: string) {
    return this.forms.getPublicFormForJob(id);
  }

  /** Reads a resume to pre-fill a form. Nothing is stored. */
  @Public()
  @PerMinute(5)
  @HttpCode(200)
  @Post('resume/parse')
  parseResume(@Body() dto: ParseResumeDto) {
    return this.profiles.parseResume(dto.resume);
  }

  // ---- Account ------------------------------------------------------------------------

  @Public()
  @PerMinute(5)
  @HttpCode(200)
  @Post('otp/request-register')
  requestCode(@Body() dto: RequestCandidateCodeDto) {
    return this.portal.requestRegistrationOTP(dto.email, dto.firstName, dto.tenantId);
  }

  @Public()
  @PerMinute(10)
  @Post('otp/verify-register')
  register(@Body() dto: RegisterCandidateDto) {
    return this.portal.verifyOTPAndRegister(dto);
  }

  @Public()
  @PerMinute(10)
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginCandidateDto) {
    return this.portal.login(dto);
  }

  @Public()
  @PerMinute(5)
  @HttpCode(200)
  @Post('password-reset/request')
  async requestReset(@Body() dto: CandidateResetRequestDto) {
    await this.portal.requestPasswordReset(dto.email, dto.tenantId);
    return { success: true, message: 'If the email exists, a reset link has been sent.' };
  }

  @Public()
  @PerMinute(10)
  @HttpCode(200)
  @Post('password-reset/confirm')
  async confirmReset(@Body() dto: CandidateResetConfirmDto) {
    await this.portal.resetPassword(dto.token, dto.newPassword);
    return { success: true };
  }

  @PerMinute(10)
  @HttpCode(200)
  @Post('change-password')
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: CandidateChangePasswordDto) {
    await this.portal.changePassword(
      user.userId,
      user.tenantId,
      dto.currentPassword,
      dto.newPassword,
    );
    return { success: true };
  }

  // ---- Profile ------------------------------------------------------------------------

  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.portal.getProfile(user.userId, user.tenantId);
  }

  @Get('profile/enhanced')
  enhancedProfile(@CurrentUser() user: AuthUser) {
    return this.profiles.getEnhancedProfile(user.userId, user.tenantId);
  }

  @Patch('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateCandidateProfileDto) {
    return this.portal.updateProfile(user.userId, user.tenantId, dto);
  }

  @HttpCode(200)
  @Post('resume/import')
  importResume(@CurrentUser() user: AuthUser, @Body() dto: ParseResumeDto) {
    return this.profiles.importAndParseResume(user.userId, user.tenantId, dto.resume);
  }

  @Get('files/:id')
  async downloadFile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const owner = { tenantId: user.tenantId, candidateUserId: user.userId };
    return asDownload(await this.files.open(id, owner));
  }

  @Get('onboarding/status')
  onboardingStatus(@CurrentUser() user: AuthUser) {
    return this.portal.getOnboardingStatus(user.userId, user.tenantId);
  }

  @HttpCode(200)
  @Post('onboarding/complete')
  completeOnboarding(@CurrentUser() user: AuthUser, @Body() dto: UpdateCandidateProfileDto) {
    return this.portal.completeOnboarding(user.userId, user.tenantId, dto);
  }

  @HttpCode(200)
  @Post('onboarding/skip')
  skipOnboarding(@CurrentUser() user: AuthUser) {
    return this.portal.skipOnboarding(user.userId, user.tenantId);
  }

  @HttpCode(200)
  @Post('tutorial/dismiss')
  dismissTutorial(@CurrentUser() user: AuthUser) {
    return this.portal.dismissTutorial(user.userId, user.tenantId);
  }

  // ---- Applications -------------------------------------------------------------------

  @Post('apply')
  apply(@CurrentUser() user: AuthUser, @Body() dto: ApplyDto) {
    return this.forms.applyToJob(user, dto);
  }

  @Get('applications')
  myApplications(@CurrentUser() user: AuthUser) {
    return this.applications.listForCandidate(user.userId);
  }

  @HttpCode(200)
  @Post('applications/:id/withdraw')
  async withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.applications.withdraw(user.userId, id);
    return { success: true };
  }

  @HttpCode(200)
  @Post('applications/:id/offer-response')
  async respondToOffer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OfferResponseDto,
  ) {
    await this.applications.respondToOffer(user.userId, id, dto.accept);
    return { success: true };
  }

  @Get('interviews')
  myInterviews(@CurrentUser() user: AuthUser) {
    return this.portal.getMyInterviews(user);
  }

  // ---- Messages -----------------------------------------------------------------------

  @Get('messages')
  async myMessages(@CurrentUser() user: AuthUser) {
    const { messages, total } = await this.messages.getMessages(user.tenantId, user.email);
    const unread = await this.messages.getUnreadCount(user.tenantId, user.email);
    return { data: messages, total, unread };
  }

  @Post('messages/:id/reply')
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CandidateReplyDto,
  ) {
    return this.messages.replyToMessage(id, user, dto.content);
  }

  @Put('messages/:id/read')
  markRead(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.markAsRead(id, user.tenantId, user.email);
  }

  // ---- Saved jobs ---------------------------------------------------------------------

  @Get('saved-jobs')
  async savedJobs(@CurrentUser() user: AuthUser) {
    return { savedJobs: await this.portal.getSavedJobs(user.userId, user.tenantId) };
  }

  @Post('saved-jobs')
  async saveJob(@CurrentUser() user: AuthUser, @Body() dto: SavedJobDto) {
    return { success: await this.portal.saveJob(user.userId, dto.jobId, user.tenantId) };
  }

  @Delete('saved-jobs/:jobId')
  async unsaveJob(@CurrentUser() user: AuthUser, @Param('jobId', ParseUUIDPipe) jobId: string) {
    return { success: await this.portal.unsaveJob(user.userId, jobId, user.tenantId) };
  }
}
