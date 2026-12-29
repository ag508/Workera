import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsModule } from '../applications/applications.module';
import { InboundApplication, Job, JobPosting } from '../database/entities';
import { MessagesModule } from '../messages/messages.module';
import { InboundService } from './inbound.service';
import { JobBoardsController } from './job-boards.controller';
import { JobBoardsService } from './job-boards.service';
import { MailboxService } from './mailbox.service';
import { PublishersService } from './publishers.service';
import { JobBoardSettingsService } from './settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([InboundApplication, Job, JobPosting]), JwtModule.register({}), ApplicationsModule, MessagesModule],
  controllers: [JobBoardsController],
  providers: [InboundService, JobBoardsService, JobBoardSettingsService, MailboxService, PublishersService],
  exports: [JobBoardsService],
})
export class JobBoardsModule {}
