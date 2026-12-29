import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Job, Application, Candidate, Resume } from '../database/entities';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { ApplicantSearchService } from './applicant-search.service';
import { AiModule } from '../ai/ai.module';
import { ActivityFeedModule } from '../activity-feed/activity-feed.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { JobBoardsModule } from '../job-boards/job-boards.module';
import { HeadcountModule } from '../requisitions/headcount.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Job, Application, Candidate, Resume]),
    AiModule,
    NotificationsModule,
    IntegrationsModule,
    ActivityFeedModule,
    HeadcountModule,
    JobBoardsModule,
  ],
  controllers: [JobsController],
  providers: [JobsService, ApplicantSearchService],
  exports: [JobsService, ApplicantSearchService],
})
export class JobsModule {}
