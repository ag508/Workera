import { Global, Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { EmbeddingService } from './embedding.service';
import { NvidiaNimService } from './nvidia-nim.service';

@Global()
@Module({
  controllers: [AiController],
  providers: [NvidiaNimService, EmbeddingService, AiService],
  exports: [NvidiaNimService, EmbeddingService, AiService],
})
export class AiModule {}
