import { Module } from '@nestjs/common';
import { RequisitionsModule } from '../requisitions/requisitions.module';
import { DemoController } from './demo.controller';
import { DemoService } from './demo.service';

@Module({ imports: [RequisitionsModule], controllers: [DemoController], providers: [DemoService] })
export class DemoModule {}
