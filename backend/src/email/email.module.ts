import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkeraEmailService } from './workera-email.service';
import { EmailRetryService } from './email-retry.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { OTPService } from './otp.service';
import { Otp } from '../database/entities/otp.entity';

@Global()
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Otp]), NotificationsModule],
  providers: [WorkeraEmailService, EmailRetryService, OTPService],
  exports: [WorkeraEmailService, OTPService],
})
export class EmailModule {}
