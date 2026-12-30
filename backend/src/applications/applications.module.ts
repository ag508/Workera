import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityFeedModule } from '../activity-feed/activity-feed.module';
import { AIResumeParserService } from '../candidates/ai-resume-parser.service';
import { Application } from '../database/entities/application.entity';
import { Candidate } from '../database/entities/candidate.entity';
import { Resume } from '../database/entities/resume.entity';
import { FilesModule } from '../files/files.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { HeadcountModule } from '../requisitions/headcount.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { ResumeIntakeService } from './resume-intake.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Application, Candidate, Resume]),
    ActivityFeedModule,
    FilesModule,
    HeadcountModule,
    NotificationsModule,
  ],
  controllers: [ApplicationsController],
  providers: [ApplicationsService, ResumeIntakeService, AIResumeParserService],
  exports: [ApplicationsService, ResumeIntakeService, AIResumeParserService, FilesModule],
})
export class ApplicationsModule {}
