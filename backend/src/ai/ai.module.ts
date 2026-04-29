import { Global, Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { AIRankingService } from './ai-ranking.service';
import { NvidiaNimService } from './nvidia-nim.service';

@Global()
@Module({
  controllers: [AiController],
  providers: [NvidiaNimService, AiService, AIRankingService],
  exports: [NvidiaNimService, AiService, AIRankingService],
})
export class AiModule {}
