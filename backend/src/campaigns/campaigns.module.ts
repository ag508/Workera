import { Module } from '@nestjs/common';
import { ActivityFeedModule } from '../activity-feed/activity-feed.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';

@Module({
  imports: [ActivityFeedModule],
  controllers: [CampaignsController],
  providers: [CampaignsService],
})
export class CampaignsModule {}
