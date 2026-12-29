import { readPlace } from '../job-boards/place';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, MoreThan, Repository } from 'typeorm';
import { CandidateUser } from '../database/entities/candidate-user.entity';
import { Interview } from '../database/entities/interview.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import {
  LoginCandidateDto,
  RegisterCandidateDto,
  UpdateCandidateProfileDto,
} from './candidate-portal.dto';
import { Job, JobStatus } from '../database/entities/job.entity';
import { WorkeraEmailService } from '../email/workera-email.service';
import { OTPService } from '../email/otp.service';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { JwtService } from '@nestjs/jwt';

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

export interface CandidateAuthResponse {
  accessToken: string;
  candidate: Omit<CandidateUser, 'passwordHash'>;
}

@Injectable()
export class CandidatePortalService {
  private readonly logger = new Logger(CandidatePortalService.name);

  constructor(
    @InjectRepository(CandidateUser)
    private candidateUserRepository: Repository<CandidateUser>,
    @InjectRepository(Interview)
    private interviewRepository: Repository<Interview>,
    @InjectRepository(Tenant)
    private tenantRepository: Repository<Tenant>,
    @InjectRepository(Job)
    private jobRepository: Repository<Job>,
    private jwtService: JwtService,
    private emailService: WorkeraEmailService,
    private otpService: OTPService,
  ) {}

  // ============================================================================
  // OTP REGISTRATION
  // ============================================================================

  /**
   * Request OTP for registration
   */
  async requestRegistrationOTP(
    email: string,
    firstName: string,
    tenantId: string,
  ): Promise<{ success: boolean; message: string; expiresIn?: number }> {
    // Check if already registered
    const existing = await this.candidateUserRepository.findOne({
      where: { email, tenantId },
    });

    if (existing) {
      throw new ConflictException('This email is already registered. Please sign in instead.');
    }

    const result = await this.otpService.sendOTP(email, firstName, 'register');

    if (!result.success) {
      throw new BadRequestException('Failed to send verification code');
    }

    return {
      success: true,
      message: 'Verification code sent',
      expiresIn: result.expiresIn,
    };
  }

  /**
   * Verify OTP and complete registration
   */
  async verifyOTPAndRegister(
    dto: RegisterCandidateDto,
  ): Promise<CandidateAuthResponse> {
    // Verify OTP
    const verification = await this.otpService.verifyOTP(dto.email, dto.otpCode, 'register');

    if (!verification.valid) {
      throw new UnauthorizedException(verification.error || 'Invalid verification code');
    }

    // Check if already registered
    const existing = await this.candidateUserRepository.findOne({
      where: { email: dto.email, tenantId: dto.tenantId },
    });

    if (existing) {
      throw new ConflictException('This email is already registered. Please sign in instead.');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(dto.password, 10);

    // Create candidate user with email verified
    const candidate = this.candidateUserRepository.create({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      tenantId: dto.tenantId,
      isEmailVerified: true,
      emailVerifiedAt: new Date(),
      onboardingCompleted: false, // Will go through onboarding
      tutorialDismissed: false,
    });

    const savedCandidate = await this.candidateUserRepository.save(candidate);

    this.logger.log(`New candidate registered via OTP: ${savedCandidate.email}`);

    // Generate JWT token
    const accessToken = this.generateToken(savedCandidate);

    // Remove password hash from response
    const { passwordHash: _, emailVerificationToken: _v, resetPasswordToken: _r, ...candidateData } = savedCandidate;

    return {
      accessToken,
      candidate: candidateData as any,
    };
  }

  // ============================================================================
  // ONBOARDING
  // ============================================================================

  /**
   * Get onboarding status
   */
  async getOnboardingStatus(candidateId: string, tenantId: string): Promise<{
    completed: boolean;
    tutorialDismissed: boolean;
    profile: Partial<CandidateUser>;
  }> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    return {
      completed: candidate.onboardingCompleted,
      tutorialDismissed: candidate.tutorialDismissed,
      profile: {
        firstName: candidate.firstName,
        lastName: candidate.lastName,
        email: candidate.email,
        phone: candidate.phone,
        headline: candidate.headline,
        bio: candidate.bio,
        skills: candidate.skills,
        location: candidate.location,
        linkedinUrl: candidate.linkedinUrl,
        githubUrl: candidate.githubUrl,
        portfolioUrl: candidate.portfolioUrl,
      },
    };
  }

  /**
   * Complete onboarding
   */
  async completeOnboarding(
    candidateId: string,
    tenantId: string,
    profileData?: UpdateCandidateProfileDto,
  ): Promise<CandidateUser> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    // Update profile data if provided
    if (profileData) {
      Object.assign(candidate, profileData);
    }

    candidate.onboardingCompleted = true;
    candidate.onboardingCompletedAt = new Date();

    const savedCandidate = await this.candidateUserRepository.save(candidate);

    this.logger.log(`Candidate ${candidateId} completed onboarding`);

    // Send welcome email
    const portalUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/portal`;
    try {
      await this.emailService.sendWelcomeCandidate(
        savedCandidate.email,
        { userName: savedCandidate.firstName, portalUrl },
        savedCandidate.tenantId,
      );
    } catch (error) {
      this.logger.error(`Failed to send welcome email: ${error.message}`);
    }

    return savedCandidate;
  }

  /**
   * Skip onboarding
   */
  async skipOnboarding(candidateId: string, tenantId: string): Promise<CandidateUser> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    candidate.onboardingCompleted = true;
    candidate.onboardingCompletedAt = new Date();

    return this.candidateUserRepository.save(candidate);
  }

  /**
   * Dismiss tutorial
   */
  async dismissTutorial(candidateId: string, tenantId: string): Promise<{ success: boolean }> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    candidate.tutorialDismissed = true;
    await this.candidateUserRepository.save(candidate);

    return { success: true };
  }

  /**
   * Login candidate
   */
  async login(dto: LoginCandidateDto): Promise<CandidateAuthResponse> {
    // Find candidate with password
    const candidate = await this.candidateUserRepository
      .createQueryBuilder('candidate')
      .addSelect('candidate.passwordHash')
      .where('LOWER(candidate.email) = :email', { email: dto.email })
      .andWhere('candidate.tenantId = :tenantId', { tenantId: dto.tenantId })
      .getOne();

    if (!candidate) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(dto.password, candidate.passwordHash);

    if (!isValidPassword) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Applications and messages are matched by email, so it has to be proven first.
    if (!candidate.isEmailVerified) {
      throw new ForbiddenException(
        'Confirm your email first: use "Forgot password" to receive a link.',
      );
    }

    await this.candidateUserRepository.update(candidate.id, { lastLoginAt: new Date() });

    this.logger.log(`Candidate logged in: ${candidate.email}`);

    // Generate JWT token
    const accessToken = this.generateToken(candidate);

    // Remove password hash from response
    const { passwordHash: _, emailVerificationToken: _v, resetPasswordToken: _r, ...candidateData } = candidate;

    return {
      accessToken,
      candidate: candidateData as any,
    };
  }

  /**
   * Get candidate profile
   */
  async getProfile(candidateId: string, tenantId: string): Promise<CandidateUser> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    return candidate;
  }

  /**
   * Update candidate profile
   */
  async updateProfile(
    candidateId: string,
    tenantId: string,
    updates: UpdateCandidateProfileDto,
  ): Promise<CandidateUser> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    Object.assign(candidate, updates);

    return this.candidateUserRepository.save(candidate);
  }

  /**
   * Change password
   */
  async changePassword(
    candidateId: string,
    tenantId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const candidate = await this.candidateUserRepository
      .createQueryBuilder('candidate')
      .addSelect('candidate.passwordHash')
      .where('candidate.id = :id', { id: candidateId })
      .andWhere('candidate.tenantId = :tenantId', { tenantId })
      .getOne();

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    // Verify current password
    const isValid = await bcrypt.compare(currentPassword, candidate.passwordHash);

    if (!isValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    // Hash new password
    candidate.passwordHash = await bcrypt.hash(newPassword, 10);

    await this.candidateUserRepository.save(candidate);

    this.logger.log(`Password changed for candidate: ${candidate.email}`);
  }

  /**
   * Request password reset
   */
  async requestPasswordReset(email: string, tenantId: string): Promise<void> {
    const candidate = await this.candidateUserRepository.findOneBy({
      email: ILike(email.replace(/[\\%_]/g, '\\$&')),
      tenantId,
    });

    if (!candidate) {
      // Don't reveal whether email exists
      this.logger.warn(`Password reset requested for non-existent email: ${email}`);
      return;
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetExpires = new Date(Date.now() + 3600000); // 1 hour

    await this.candidateUserRepository.update(candidate.id, {
      resetPasswordToken: sha256(resetToken),
      resetPasswordExpires: resetExpires,
    });

    this.logger.log(`Password reset token generated for: ${email}`);

    // Send password reset email
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const resetLink = `${frontendUrl}/portal/reset-password?token=${resetToken}`;
    try {
      await this.emailService.sendPasswordReset(
        candidate.email,
        candidate.firstName,
        resetLink,
        candidate.tenantId,
      );
      this.logger.log(`Password reset email sent to: ${email}`);
    } catch (error) {
      this.logger.error(`Failed to send password reset email: ${error.message}`);
      // Don't fail if email fails - user can try again
    }
  }

  /**
   * Reset password with token
   */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    const candidate = await this.candidateUserRepository.findOneBy({
      resetPasswordToken: sha256(token),
      resetPasswordExpires: MoreThan(new Date()),
    });
    if (!candidate) {
      throw new BadRequestException('This reset link is invalid or has expired');
    }
    await this.candidateUserRepository.update(candidate.id, {
      passwordHash: await bcrypt.hash(newPassword, 10),
      resetPasswordToken: null,
      resetPasswordExpires: null,
      // Only the owner of the mailbox could have opened the link.
      isEmailVerified: true,
      emailVerifiedAt: candidate.emailVerifiedAt || new Date(),
    });
  }

  /** The candidate's interviews, without the team's notes and feedback. */
  async getMyInterviews(user: AuthUser) {
    const interviews = await this.interviewRepository
      .createQueryBuilder('interview')
      .innerJoinAndSelect('interview.application', 'application')
      .innerJoinAndSelect('application.job', 'job')
      .innerJoin('application.candidate', 'candidate')
      .leftJoin('interview.interviewer', 'interviewer')
      .addSelect(['interviewer.id', 'interviewer.firstName', 'interviewer.lastName'])
      .where('job.tenantId = :tenantId', { tenantId: user.tenantId })
      .andWhere('LOWER(candidate.email) = :email', { email: user.email.toLowerCase() })
      .orderBy('interview.scheduledAt', 'ASC')
      .getMany();
    return interviews.map((i) => ({
      id: i.id,
      applicationId: i.applicationId,
      jobTitle: i.application.job.title,
      type: i.type,
      status: i.status,
      scheduledAt: i.scheduledAt,
      timezone: i.timezone,
      durationMinutes: i.durationMinutes,
      meetingLink: i.meetingLink,
      location: i.location,
      interviewerName: i.interviewer
        ? `${i.interviewer.firstName || ''} ${i.interviewer.lastName || ''}`.trim()
        : null,
    }));
  }

  /** Public company details for the portal at /careers/<slug>. */
  async getCompany(slug: string) {
    const tenant = await this.tenantRepository.findOneBy({ domain: slug });
    if (!tenant) throw new NotFoundException('Company not found');
    const { brandName, brandTagline, brandLogoUrl } = (tenant.settings || {}) as any;
    return { id: tenant.id, slug, name: brandName || tenant.name, tagline: brandTagline, logoUrl: brandLogoUrl };
  }

  /**
   * Browse available jobs
   */
  async browseJobs(
    tenantId: string,
    filters?: {
      location?: string;
      keywords?: string;
      limit?: number;
      offset?: number;
    },
  ): Promise<{ jobs: Job[]; total: number }> {
    const query = this.jobRepository
      .createQueryBuilder('job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('job.status = :status', { status: JobStatus.POSTED });

    if (filters?.location) {
      query.andWhere('job.location ILIKE :location', {
        location: `%${filters.location}%`,
      });
    }

    if (filters?.keywords) {
      query.andWhere(
        '(job.title ILIKE :keywords OR job.description ILIKE :keywords)',
        { keywords: `%${filters.keywords}%` },
      );
    }

    const total = await query.getCount();

    if (filters?.limit) {
      query.limit(filters.limit);
    }

    if (filters?.offset) {
      query.offset(filters.offset);
    }

    query.orderBy('job.createdAt', 'DESC');

    const jobs = await query.getMany();

    return { jobs, total };
  }

  /**
   * Get job details
   */
  async getJobDetails(jobId: string) {
    const found = await this.jobRepository.findOne({
      where: { id: jobId, status: JobStatus.POSTED },
      relations: { tenant: true },
    });
    if (!found) throw new NotFoundException('Job not found');
    await this.jobRepository.increment({ id: jobId }, 'viewCount', 1);
    const { tenant, ...job } = found;
    // Search engines want the parts of an address, not one line.
    return { ...job, place: readPlace(job.location, tenant.settings?.jobBoards?.country) };
  }

  /**
   * Get saved jobs for a candidate
   */
  async getSavedJobs(candidateId: string, tenantId: string): Promise<Job[]> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate || !candidate.savedJobIds || candidate.savedJobIds.length === 0) {
      return [];
    }

    const jobs = await this.jobRepository.find({
      where: candidate.savedJobIds.map(id => ({ id, tenantId, status: JobStatus.POSTED })),
    });

    return jobs;
  }

  /**
   * Save a job for a candidate
   */
  async saveJob(candidateId: string, jobId: string, tenantId: string): Promise<boolean> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      return false;
    }

    const savedJobIds = candidate.savedJobIds || [];
    if (!savedJobIds.includes(jobId)) {
      savedJobIds.push(jobId);
      candidate.savedJobIds = savedJobIds;
      await this.candidateUserRepository.save(candidate);
    }

    return true;
  }

  /**
   * Remove a saved job for a candidate
   */
  async unsaveJob(candidateId: string, jobId: string, tenantId: string): Promise<boolean> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      return false;
    }

    const savedJobIds = candidate.savedJobIds || [];
    candidate.savedJobIds = savedJobIds.filter(id => id !== jobId);
    await this.candidateUserRepository.save(candidate);

    return true;
  }

  /**
   * Private helper methods
   */
  private generateToken(candidate: CandidateUser): string {
    const payload = {
      sub: candidate.id,
      email: candidate.email,
      tenantId: candidate.tenantId,
      type: 'candidate',
    };

    return this.jwtService.sign(payload, { expiresIn: '7d' });
  }
}
