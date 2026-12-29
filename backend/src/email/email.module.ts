import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkeraEmailService } from './workera-email.service';
import { OTPService } from './otp.service';
import { Otp } from '../database/entities/otp.entity';

@Global()
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Otp])],
  providers: [WorkeraEmailService, OTPService],
  exports: [WorkeraEmailService, OTPService],
})
export class EmailModule {}
