import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkeraEmailService } from './workera-email.service';
import { OTPService } from './otp.service';
import { ResendTemplatesService } from './resend-templates.service';
import { Otp } from '../database/entities/otp.entity';

@Global()
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Otp])],
  providers: [WorkeraEmailService, OTPService, ResendTemplatesService],
  exports: [WorkeraEmailService, OTPService, ResendTemplatesService],
})
export class EmailModule {}
