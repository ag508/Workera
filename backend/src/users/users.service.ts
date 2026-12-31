import { AuthUser } from '../auth/decorators/current-user.decorator';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { OnboardingStep, User, UserRole } from '../database/entities/user.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { OTPService } from '../email/otp.service';
import { createOrganizationDefaults } from '../organization/organization.defaults';
import { EmailService } from '../email/email.service';
import {
  AcceptInvitationDto,
  ChangePasswordDto,
  InviteUserDto,
  LoginUserDto,
  OnboardingCompanyDto,
  RegisterUserDto,
  ResetPasswordDto,
  UpdateMemberDto,
  UpdateProfileDto,
  VerifyOTPDto,
} from './users.dto';
import { PRODUCT } from '../common/brand';

export type SafeUser = Omit<User, 'password'>;

export interface UserAuthResponse {
  accessToken: string;
  user: SafeUser;
}

const withoutPassword = ({ password: _password, ...user }: User): SafeUser => user as SafeUser;

/** Recruiter emails are unique across all companies, so sign-in never needs a tenant. */
const INVITATION_DAYS = 7;
const ROLE_NAME: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'admin',
  [UserRole.RECRUITER]: 'recruiter',
  [UserRole.HIRING_MANAGER]: 'hiring manager',
  [UserRole.VIEWER]: 'viewer',
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private jwtService: JwtService,
    private otpService: OTPService,
    private emailService: EmailService,
  ) {}

  // ---- Sign in, sign up, reset ------------------------------------------------

  async login(dto: LoginUserDto): Promise<UserAuthResponse> {
    const user = await this.findByEmail(dto.email, true);
    const passwordOk = !!user?.password && (await bcrypt.compare(dto.password, user.password));
    if (!passwordOk || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.authResponse(user);
  }

  async requestLoginOTP(email: string) {
    return this.sendCodeIfKnown(email, 'login');
  }

  async verifyOTPAndLogin(dto: VerifyOTPDto): Promise<UserAuthResponse> {
    const user = await this.findByEmail(dto.email);
    if (!user?.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }
    await this.requireCode(dto.email, dto.otpCode, 'login');
    return this.authResponse(user);
  }

  async requestRegistrationOTP(email: string, firstName: string) {
    if (await this.findByEmail(email)) {
      throw new ConflictException('This email is already registered. Please sign in instead.');
    }
    const result = await this.otpService.sendOTP(email, firstName, 'register');
    if (!result.success) {
      throw new BadRequestException('Failed to send verification code. Please try again.');
    }
    return {
      success: true,
      message: 'Verification code sent to your email',
      expiresIn: result.expiresIn,
    };
  }

  async verifyOTPAndRegister(dto: RegisterUserDto): Promise<UserAuthResponse> {
    await this.requireCode(dto.email, dto.otpCode, 'register');
    if (await this.findByEmail(dto.email)) {
      throw new ConflictException('This email is already registered. Please sign in instead.');
    }

    const password = await bcrypt.hash(dto.password, 10);
    const companyName = dto.companyName || `${dto.firstName} ${dto.lastName}'s workspace`;

    const user = await this.userRepository.manager.transaction(async (manager) => {
      const tenant = await manager.save(
        manager.create(Tenant, {
          name: companyName,
          domain: this.tenantSlug(companyName),
          settings: { brandName: companyName },
        }),
      );
      const user = await manager.save(
        manager.create(User, {
          email: dto.email,
          password,
          firstName: dto.firstName,
          lastName: dto.lastName,
          companyName: dto.companyName,
          role: UserRole.ADMIN,
          tenantId: tenant.id,
          emailVerified: true,
          emailVerifiedAt: new Date(),
          onboardingStep: OnboardingStep.PROFILE_INFO,
        }),
      );
      await createOrganizationDefaults(manager, tenant.id, companyName, user.id);
      return user;
    });

    this.logger.log(`Company registered: tenant ${user.tenantId}`);
    return this.authResponse(user);
  }

  async requestPasswordResetOTP(email: string) {
    return this.sendCodeIfKnown(email, 'password-reset');
  }

  async resetPasswordWithOTP(dto: ResetPasswordDto) {
    await this.requireCode(dto.email, dto.otpCode, 'password-reset');
    const user = await this.findByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedException('Invalid reset code');
    }
    await this.userRepository.update(user.id, {
      password: await bcrypt.hash(dto.newPassword, 10),
      // Receiving the code proves the address, which is how invited users verify.
      emailVerified: true,
      emailVerifiedAt: user.emailVerifiedAt || new Date(),
    });
    return { success: true, message: 'Password has been reset successfully' };
  }

  async acceptInvitation({ email, token, password }: AcceptInvitationDto): Promise<UserAuthResponse> {
    const { valid } = await this.otpService.verifyOTP(email, token, 'invitation');
    const user = valid && (await this.findByEmail(email));
    if (!user?.isActive) {
      throw new BadRequestException('This invitation has expired or was used already. Ask for a code instead.');
    }
    user.emailVerified = true;
    user.emailVerifiedAt = new Date();
    await this.userRepository.update(user.id, {
      password: await bcrypt.hash(password, 10),
      emailVerified: true,
      emailVerifiedAt: user.emailVerifiedAt,
    });
    return this.authResponse(user);
  }

  // ---- My account -------------------------------------------------------------

  async getById(id: string, tenantId: string): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(id: string, tenantId: string, dto: UpdateProfileDto): Promise<User> {
    const user = await this.getById(id, tenantId);
    for (const key of ['firstName', 'lastName', 'phone', 'jobTitle'] as const) {
      if (dto[key] !== undefined) user[key] = dto[key];
    }
    if (!user.onboardingCompleted) user.onboardingStep = OnboardingStep.COMPANY_INFO;
    return this.userRepository.save(user);
  }

  async changePassword(id: string, tenantId: string, dto: ChangePasswordDto) {
    const { email } = await this.getById(id, tenantId);
    const user = await this.findByEmail(email, true);
    if (!user.password || !(await bcrypt.compare(dto.currentPassword, user.password))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.userRepository.update(id, { password: await bcrypt.hash(dto.newPassword, 10) });
    return { success: true, message: 'Password changed' };
  }

  // ---- Onboarding ---------------------------------------------------------------

  async updateCompany(id: string, tenantId: string, dto: OnboardingCompanyDto): Promise<User> {
    const user = await this.getById(id, tenantId);
    user.companyName = dto.companyName;
    if (dto.companyWebsite !== undefined) user.companyWebsite = dto.companyWebsite;
    if (dto.companySize !== undefined) user.companySize = dto.companySize;
    if (dto.industry !== undefined) user.industry = dto.industry;
    if (!user.onboardingCompleted) user.onboardingStep = OnboardingStep.PREFERENCES;

    return this.userRepository.manager.transaction(async (manager) => {
      const { settings } = await manager.findOneByOrFail(Tenant, { id: tenantId });
      await manager.update(Tenant, tenantId, {
        name: dto.companyName,
        settings: { ...settings, brandName: dto.companyName } as any,
      });
      return manager.save(user);
    });
  }

  async finishOnboarding(id: string, tenantId: string, welcome: boolean): Promise<User> {
    const user = await this.getById(id, tenantId);
    user.onboardingStep = OnboardingStep.COMPLETED;
    user.onboardingCompleted = true;
    user.onboardingCompletedAt = user.onboardingCompletedAt || new Date();
    const saved = await this.userRepository.save(user);

    if (welcome) {
      const base = process.env.FRONTEND_URL || 'http://localhost:3000';
      await this.emailService.sendWelcomeRecruiter(
        saved.email,
        saved.firstName || 'there',
        `${base}/dashboard`,
      );
    }
    return saved;
  }

  async dismissTutorial(id: string, tenantId: string) {
    const user = await this.getById(id, tenantId);
    await this.userRepository.update(user.id, { tutorialDismissed: true });
    return { success: true };
  }

  async getOnboardingStatus(id: string, tenantId: string) {
    const user = await this.getById(id, tenantId);
    return {
      step: user.onboardingStep,
      completed: user.onboardingCompleted,
      tutorialDismissed: user.tutorialDismissed,
      profile: {
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        jobTitle: user.jobTitle,
      },
      company: {
        companyName: user.companyName,
        companyWebsite: user.companyWebsite,
        companySize: user.companySize,
        industry: user.industry,
      },
    };
  }

  // ---- Team -----------------------------------------------------------------------

  findAll(tenantId: string): Promise<User[]> {
    return this.userRepository.find({
      where: { tenantId },
      select: [
        'id',
        'email',
        'firstName',
        'lastName',
        'role',
        'approvalRoles',
        'jobTitle',
        'avatar',
        'isActive',
        'emailVerified',
        'createdAt',
      ],
      order: { createdAt: 'ASC' },
    });
  }

  /** The invitee chooses a password through a link; a code by email works as well, any time. */
  async invite({ tenantId, userId }: AuthUser, dto: InviteUserDto): Promise<SafeUser> {
    if (await this.findByEmail(dto.email)) {
      throw new ConflictException(`This email already has a ${PRODUCT} account`);
    }
    const tenant = await this.userRepository.manager.findOneByOrFail(Tenant, { id: tenantId });
    const user = await this.userRepository.save(
      this.userRepository.create({
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: dto.role,
        tenantId,
        companyName: tenant.name,
        onboardingStep: OnboardingStep.COMPLETED,
        onboardingCompleted: true,
      }),
    );
    const inviter = await this.getById(userId, tenantId);
    const token = await this.otpService.createInvitation(user.email, INVITATION_DAYS);
    const base = process.env.FRONTEND_URL || 'http://localhost:3000';
    // After the #, so that the token does not end up in server logs.
    const inviteUrl = `${base}/invitation#${new URLSearchParams({ email: user.email, token })}`;
    if (!['production', 'test'].includes(process.env.NODE_ENV)) {
      this.logger.log(`[dev] Invitation for ${user.email}: ${inviteUrl}`);
    }
    const { success, error } = await this.emailService.sendInvitation(user.email, {
      userName: user.firstName,
      inviterName: `${inviter.firstName || ''} ${inviter.lastName || ''}`.trim() || inviter.email,
      companyName: tenant.name,
      role: ROLE_NAME[user.role],
      inviteUrl,
      resetUrl: `${base}/forgot-password`,
      days: INVITATION_DAYS,
    }, { tenantId, email: inviter.email });
    if (!success) this.logger.error(`Invitation was not sent: ${error}`);
    return withoutPassword(user);
  }

  async updateMember(tenantId: string, id: string, dto: UpdateMemberDto): Promise<User> {
    const user = await this.getById(id, tenantId);
    const staysAdmin =
      (dto.role ?? user.role) === UserRole.ADMIN && (dto.isActive ?? user.isActive);
    if (user.role === UserRole.ADMIN && user.isActive && !staysAdmin) {
      const admins = await this.userRepository.count({
        where: { tenantId, role: UserRole.ADMIN, isActive: true },
      });
      if (admins <= 1) {
        throw new BadRequestException('A company needs at least one active admin');
      }
    }
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    if (dto.approvalRoles !== undefined) user.approvalRoles = dto.approvalRoles;
    return this.userRepository.save(user);
  }

  // ---- Helpers ---------------------------------------------------------------------

  private findByEmail(email: string, includePassword = false): Promise<User | null> {
    const query = this.userRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = :email', { email: email.toLowerCase() });
    if (includePassword) query.addSelect('user.password');
    return query.getOne();
  }

  private async sendCodeIfKnown(email: string, purpose: 'login' | 'password-reset') {
    const user = await this.findByEmail(email);
    if (user?.isActive) {
      const result = await this.otpService.sendOTP(user.email, user.firstName || 'there', purpose);
      if (!result.success) this.logger.error(`Could not send ${purpose} code: ${result.error}`);
    }
    // Same answer either way, so this cannot be used to discover accounts.
    return { success: true, message: 'If the email exists, a code has been sent.', expiresIn: 600 };
  }

  private async requireCode(
    email: string,
    code: string,
    purpose: 'login' | 'register' | 'password-reset',
  ) {
    const result = await this.otpService.verifyOTP(email, code, purpose);
    if (!result.valid) throw new UnauthorizedException(result.error || 'Invalid code');
  }

  private authResponse(user: User): UserAuthResponse {
    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        tenantId: user.tenantId,
        role: user.role,
        type: 'user',
      },
      { expiresIn: '8h' },
    );
    return { accessToken, user: withoutPassword(user) };
  }

  private tenantSlug(name: string): string {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return `${base || 'company'}-${randomBytes(3).toString('hex')}`;
  }
}
