import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from './users.service';
import {
  AcceptInvitationDto,
  ChangePasswordDto,
  EmailDto,
  InviteUserDto,
  LoginUserDto,
  OnboardingCompanyDto,
  RegisterUserDto,
  RequestRegistrationDto,
  ResetPasswordDto,
  UpdateMemberDto,
  UpdateProfileDto,
  VerifyOTPDto,
} from './users.dto';
import { Public } from '../auth/decorators/public.decorator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { AnyRole, Roles, UserRole } from '../common/decorators/roles.decorator';

const LoginLimit = () => Throttle({ sustained: { ttl: 60000, limit: 10 } });
const SendCodeLimit = () => Throttle({ sustained: { ttl: 60000, limit: 5 } });

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ---- Sign in, sign up, reset ------------------------------------------------

  @Public()
  @LoginLimit()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginUserDto) {
    return this.usersService.login(dto);
  }

  @Public()
  @SendCodeLimit()
  @Post('otp/request-login')
  @HttpCode(HttpStatus.OK)
  requestLoginOTP(@Body() dto: EmailDto) {
    return this.usersService.requestLoginOTP(dto.email);
  }

  @Public()
  @LoginLimit()
  @Post('otp/verify-login')
  @HttpCode(HttpStatus.OK)
  verifyOTPAndLogin(@Body() dto: VerifyOTPDto) {
    return this.usersService.verifyOTPAndLogin(dto);
  }

  @Public()
  @SendCodeLimit()
  @Post('otp/request-register')
  @HttpCode(HttpStatus.OK)
  requestRegistrationOTP(@Body() dto: RequestRegistrationDto) {
    return this.usersService.requestRegistrationOTP(dto.email, dto.firstName);
  }

  /** Creates the company (tenant) and its first admin. */
  @Public()
  @LoginLimit()
  @Post('otp/verify-register')
  verifyOTPAndRegister(@Body() dto: RegisterUserDto) {
    return this.usersService.verifyOTPAndRegister(dto);
  }

  @Public()
  @SendCodeLimit()
  @Post('otp/request-password-reset')
  @HttpCode(HttpStatus.OK)
  requestPasswordResetOTP(@Body() dto: EmailDto) {
    return this.usersService.requestPasswordResetOTP(dto.email);
  }

  @Public()
  @LoginLimit()
  @Post('otp/reset-password')
  @HttpCode(HttpStatus.OK)
  resetPasswordWithOTP(@Body() dto: ResetPasswordDto) {
    return this.usersService.resetPasswordWithOTP(dto);
  }

  /** From the link in an invitation. Signs the person in. */
  @Public()
  @LoginLimit()
  @Post('invitation/accept')
  @HttpCode(HttpStatus.OK)
  acceptInvitation(@Body() dto: AcceptInvitationDto) {
    return this.usersService.acceptInvitation(dto);
  }

  // ---- My account -------------------------------------------------------------

  @Get('me')
  getProfile(@CurrentUser() user: AuthUser) {
    return this.usersService.getById(user.userId, user.tenantId);
  }

  @AnyRole()
  @Patch('me')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.userId, user.tenantId, dto);
  }

  @AnyRole()
  @LoginLimit()
  @Post('me/change-password')
  @HttpCode(HttpStatus.OK)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.usersService.changePassword(user.userId, user.tenantId, dto);
  }

  // ---- Onboarding ---------------------------------------------------------------

  @Get('onboarding/status')
  getOnboardingStatus(@CurrentUser() user: AuthUser) {
    return this.usersService.getOnboardingStatus(user.userId, user.tenantId);
  }

  @AnyRole()
  @Put('onboarding/profile')
  updateOnboardingProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.userId, user.tenantId, dto);
  }

  @Roles(UserRole.ADMIN)
  @Put('onboarding/company')
  updateOnboardingCompany(@CurrentUser() user: AuthUser, @Body() dto: OnboardingCompanyDto) {
    return this.usersService.updateCompany(user.userId, user.tenantId, dto);
  }

  @AnyRole()
  @Post('onboarding/complete')
  @HttpCode(HttpStatus.OK)
  completeOnboarding(@CurrentUser() user: AuthUser) {
    return this.usersService.finishOnboarding(user.userId, user.tenantId, true);
  }

  @AnyRole()
  @Post('onboarding/skip')
  @HttpCode(HttpStatus.OK)
  skipOnboarding(@CurrentUser() user: AuthUser) {
    return this.usersService.finishOnboarding(user.userId, user.tenantId, false);
  }

  @AnyRole()
  @Post('tutorial/dismiss')
  @HttpCode(HttpStatus.OK)
  dismissTutorial(@CurrentUser() user: AuthUser) {
    return this.usersService.dismissTutorial(user.userId, user.tenantId);
  }

  // ---- Team -----------------------------------------------------------------------

  /** Teammates, for pickers such as "interviewer" and "hiring manager". */
  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.usersService.findAll(user.tenantId);
  }

  @Roles(UserRole.ADMIN)
  @Post('invite')
  invite(@CurrentUser() user: AuthUser, @Body() dto: InviteUserDto) {
    return this.usersService.invite(user, dto);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id')
  updateMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.usersService.updateMember(user.tenantId, id, dto);
  }
}
