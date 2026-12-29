import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsModule } from '../applications/applications.module';
import {
  Application,
  ApplicationForm,
  Candidate,
  CandidateUser,
  FormSubmission,
  Interview,
  Job,
  Resume,
  Tenant,
} from '../database/entities';
import { MessagesModule } from '../messages/messages.module';
import { CandidatePortalController } from './candidate-portal.controller';
import { CandidatePortalEnhancedService } from './candidate-portal-enhanced.service';
import { CandidatePortalService } from './candidate-portal.service';
import { ConnectionsService } from './connections.service';
import { FormsController } from './forms.controller';
import { GoogleCalendarService } from './google-calendar.service';
import { IntegrationsController } from './integrations.controller';
import { JobFeedService } from './job-feed.service';
import { MeetingsService } from './meetings.service';
import { RecruitmentFormsService } from './recruitment-forms.service';
import { ZoomService } from './zoom.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Application,
      ApplicationForm,
      Candidate,
      CandidateUser,
      FormSubmission,
      Interview,
      Job,
      Resume,
      Tenant,
    ]),
    ApplicationsModule,
    MessagesModule,
  ],
  // Forms and portal first: the last controller has broader paths.
  controllers: [FormsController, CandidatePortalController, IntegrationsController],
  providers: [
    CandidatePortalEnhancedService,
    CandidatePortalService,
    ConnectionsService,
    GoogleCalendarService,
    JobFeedService,
    MeetingsService,
    RecruitmentFormsService,
    ZoomService,
  ],
  exports: [MeetingsService, RecruitmentFormsService],
})
export class IntegrationsModule {}
