import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ApprovalWorkflowService } from './approval-workflow.service';
import { HeadcountModule } from './headcount.module';
import { RequisitionsController } from './requisitions.controller';
import { RequisitionsService } from './requisitions.service';

@Module({
  imports: [HeadcountModule, JobsModule, NotificationsModule],
  controllers: [RequisitionsController],
  providers: [RequisitionsService, ApprovalWorkflowService],
  exports: [RequisitionsService],
})
export class RequisitionsModule {}
