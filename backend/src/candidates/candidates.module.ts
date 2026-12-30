import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityFeedModule } from '../activity-feed/activity-feed.module';
import { ApplicationsModule } from '../applications/applications.module';
import { Candidate } from '../database/entities';
import { GDPRModule } from '../gdpr/gdpr.module';
import { CandidatesController } from './candidates.controller';
import { CandidatesService } from './candidates.service';

@Module({
  imports: [TypeOrmModule.forFeature([Candidate]), ActivityFeedModule, ApplicationsModule, GDPRModule],
  controllers: [CandidatesController],
  providers: [CandidatesService],
  exports: [CandidatesService],
})
export class CandidatesModule {}
