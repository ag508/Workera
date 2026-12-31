import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailService } from './email.service';
import { EmailRetryService } from './email-retry.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { OTPService } from './otp.service';
import { Otp } from '../database/entities/otp.entity';

@Global()
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Otp]), NotificationsModule],
  providers: [EmailService, EmailRetryService, OTPService],
  exports: [EmailService, OTPService],
})
export class EmailModule {}
