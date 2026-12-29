import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { JobsModule } from './jobs/jobs.module';
import { AiModule } from './ai/ai.module';
import { CandidatesModule } from './candidates/candidates.module';
import { ApplicationsModule } from './applications/applications.module';
import { FilesModule } from './files/files.module';
import { InterviewsModule } from './interviews/interviews.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { RealtimeModule } from './realtime/realtime.module';
import { GDPRModule } from './gdpr/gdpr.module';
import { AuditModule } from './audit/audit.module';
import { CampaignsModule } from './campaigns/campaigns.module';
import { ActivityFeedModule } from './activity-feed/activity-feed.module';
import { DemoModule } from './demo/demo.module';
import { SearchModule } from './search/search.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { JobBoardsModule } from './job-boards/job-boards.module';
import { HealthModule } from './health/health.module';
import { OrganizationModule } from './organization/organization.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { RequisitionsModule } from './requisitions/requisitions.module';
import { MessagesModule } from './messages/messages.module';
import { UsersModule } from './users/users.module';
import { EmailModule } from './email/email.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // The first file that defines a key wins: backend/.env overrides the root .env.
      envFilePath: ['.env', '../.env'],
    }),
    // Broad per-client ceilings: saving something
    // refreshes everything on the page, for each colleague who is looking at it.
    // Login and code endpoints set much stricter limits with @Throttle().
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'burst', ttl: 1000, limit: 120 },
        { name: 'sustained', ttl: 60000, limit: 1500 },
      ],
      skipIf: () => process.env.RATE_LIMIT_DISABLED === 'true',
    }),
    SchedulerModule,
    AuthModule,
    DatabaseModule,
    JobsModule,
    AiModule,
    ApplicationsModule,
    FilesModule,
    CandidatesModule,
    InterviewsModule,
    AnalyticsModule,
    RealtimeModule,
    GDPRModule,
    AuditModule,
    CampaignsModule,
    ActivityFeedModule,
    SearchModule,
    DemoModule,
    // Before integrations, whose last controller has broader paths.
    JobBoardsModule,
    IntegrationsModule,
    HealthModule,
    OrganizationModule,
    RequisitionsModule,
    MessagesModule,
    UsersModule,
    EmailModule,
  ],
  providers: [
    // Global JWT Authentication Guard
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Enforces @Roles() after authentication
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    // Global Rate Limiting Guard
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
