import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { GDPRController } from './gdpr.controller';
import { GDPRService } from './gdpr.service';

@Module({
  imports: [IntegrationsModule],
  controllers: [GDPRController],
  providers: [GDPRService],
  exports: [GDPRService],
})
export class GDPRModule {}
