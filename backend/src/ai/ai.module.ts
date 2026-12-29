import { Global, Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { NvidiaNimService } from './nvidia-nim.service';

@Global()
@Module({
  controllers: [AiController],
  providers: [NvidiaNimService, AiService],
  exports: [NvidiaNimService, AiService],
})
export class AiModule {}
