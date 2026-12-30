import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import { Otp, OtpPurpose } from '../database/entities/otp.entity';
import { WorkeraEmailService } from './workera-email.service';

@Injectable()
export class OTPService implements OnModuleDestroy {
  private readonly logger = new Logger(OTPService.name);
  private readonly OTP_LENGTH = 6;
  private readonly OTP_EXPIRY_MINUTES = 10;
  private readonly MAX_ATTEMPTS = 3;
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor(
    private emailService: WorkeraEmailService,
    @InjectRepository(Otp) private otpRepo: Repository<Otp>,
  ) {
    this.cleanupTimer = setInterval(() => this.cleanupExpiredOTPs(), 5 * 60 * 1000);
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  private hash(email: string, code: string): string {
    return createHash('sha256').update(`${email}:${code}`).digest('hex');
  }

  private generateCode(): string {
    return randomInt(0, 10 ** this.OTP_LENGTH).toString().padStart(this.OTP_LENGTH, '0');
  }

  async sendOTP(
    email: string,
    userName: string,
    purpose: OtpPurpose = 'login',
  ): Promise<{ success: boolean; expiresIn: number; error?: string }> {
    const code = this.generateCode();
    const normEmail = email.toLowerCase();
    const expiresAt = new Date(Date.now() + this.OTP_EXPIRY_MINUTES * 60 * 1000);

    await this.otpRepo.delete({ email: normEmail, purpose });
    await this.otpRepo.save(
      this.otpRepo.create({
        email: normEmail,
        purpose,
        code: this.hash(normEmail, code),
        expiresAt,
        attempts: 0,
        verified: false,
      }),
    );

    if (!['production', 'test'].includes(process.env.NODE_ENV)) {
      this.logger.log(`[dev] Code for ${email} (${purpose}): ${code}`);
    }
    const result = await this.emailService.sendOTP(
      email,
      userName,
      code,
      this.OTP_EXPIRY_MINUTES,
    );
    // In development, don't fail the request if SMTP is unavailable — the OTP
    // is logged above and can be used directly. In production, surface the error.
    if (!result.success) {
      if (process.env.NODE_ENV === 'production') {
        return { success: false, expiresIn: 0, error: result.error };
      }
      this.logger.warn(
        `[dev] Email delivery failed (${result.error}); OTP still valid from the log above.`,
      );
    }
    return { success: true, expiresIn: this.OTP_EXPIRY_MINUTES * 60 };
  }

  /** A long code for a link in an invitation, which has to work for days. */
  async createInvitation(email: string, days: number): Promise<string> {
    const code = randomBytes(32).toString('hex');
    const address = email.toLowerCase();
    await this.otpRepo.delete({ email: address, purpose: 'invitation' });
    await this.otpRepo.save(
      this.otpRepo.create({
        email: address,
        purpose: 'invitation',
        code: this.hash(address, code),
        expiresAt: new Date(Date.now() + days * 86400000),
      }),
    );
    return code;
  }

  async verifyOTP(
    email: string,
    code: string,
    purpose: OtpPurpose = 'login',
  ): Promise<{ valid: boolean; error?: string }> {
    const normEmail = email.toLowerCase();
    const entry = await this.otpRepo.findOne({
      where: { email: normEmail, purpose },
      order: { createdAt: 'DESC' },
    });
    if (!entry) {
      return { valid: false, error: 'No OTP found. Please request a new code.' };
    }
    if (entry.verified) {
      return { valid: false, error: 'OTP has already been used.' };
    }
    if (new Date() > entry.expiresAt) {
      await this.otpRepo.delete({ id: entry.id });
      return { valid: false, error: 'OTP has expired.' };
    }
    if (entry.attempts >= this.MAX_ATTEMPTS) {
      await this.otpRepo.delete({ id: entry.id });
      return { valid: false, error: 'Too many attempts. Please request a new code.' };
    }
    if (!timingSafeEqual(Buffer.from(entry.code), Buffer.from(this.hash(normEmail, code)))) {
      entry.attempts += 1;
      await this.otpRepo.save(entry);
      return {
        valid: false,
        error: `Invalid code. ${this.MAX_ATTEMPTS - entry.attempts} attempts remaining.`,
      };
    }
    // Deleting is atomic, so two simultaneous requests cannot both use the code.
    const { affected } = await this.otpRepo.delete({ id: entry.id });
    return affected ? { valid: true } : { valid: false, error: 'Code has already been used.' };
  }

  private async cleanupExpiredOTPs(): Promise<void> {
    try {
      const { affected } = await this.otpRepo.delete({
        expiresAt: LessThan(new Date()),
      });
      if (affected && affected > 0) {
        this.logger.log(`Cleaned up ${affected} expired OTPs`);
      }
    } catch (err) {
      this.logger.warn(`OTP cleanup failed: ${(err as Error).message}`);
    }
  }
}
