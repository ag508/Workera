import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import { Otp, OtpPurpose } from '../database/entities/otp.entity';
import { WorkeraEmailService } from './workera-email.service';

@Injectable()
export class OTPService {
  private readonly logger = new Logger(OTPService.name);
  private readonly OTP_LENGTH = 6;
  private readonly OTP_EXPIRY_MINUTES = 10;
  private readonly MAX_ATTEMPTS = 3;

  constructor(
    private emailService: WorkeraEmailService,
    @InjectRepository(Otp) private otpRepo: Repository<Otp>,
  ) {
    setInterval(() => this.cleanupExpiredOTPs(), 5 * 60 * 1000);
  }

  private generateCode(): string {
    let code = '';
    for (let i = 0; i < this.OTP_LENGTH; i++) {
      code += Math.floor(Math.random() * 10).toString();
    }
    return code;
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
        code,
        expiresAt,
        attempts: 0,
        verified: false,
      }),
    );

    this.logger.log(`OTP generated for ${email} (${purpose}): ${code}`);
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
    if (entry.code !== code) {
      entry.attempts += 1;
      await this.otpRepo.save(entry);
      return {
        valid: false,
        error: `Invalid code. ${this.MAX_ATTEMPTS - entry.attempts} attempts remaining.`,
      };
    }
    entry.verified = true;
    await this.otpRepo.save(entry);
    setTimeout(() => {
      this.otpRepo.delete({ id: entry.id }).catch(() => undefined);
    }, 5000);
    return { valid: true };
  }

  async hasPendingOTP(email: string, purpose: OtpPurpose = 'login'): Promise<boolean> {
    const entry = await this.otpRepo.findOne({
      where: { email: email.toLowerCase(), purpose, verified: false },
      order: { createdAt: 'DESC' },
    });
    return !!entry && new Date() < entry.expiresAt;
  }

  async getOTPTimeRemaining(email: string, purpose: OtpPurpose = 'login'): Promise<number> {
    const entry = await this.otpRepo.findOne({
      where: { email: email.toLowerCase(), purpose },
      order: { createdAt: 'DESC' },
    });
    if (!entry || new Date() > entry.expiresAt) return 0;
    return Math.floor((entry.expiresAt.getTime() - Date.now()) / 1000);
  }

  async invalidateOTP(email: string, purpose: OtpPurpose = 'login'): Promise<void> {
    await this.otpRepo.delete({ email: email.toLowerCase(), purpose });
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
