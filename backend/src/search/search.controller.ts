import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { AnyRole } from '../common/decorators/roles.decorator';
import { SearchService } from './search.service';

export class CandidateQueryDto {
  @IsString() @IsNotEmpty() @MaxLength(5000) query: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) limit?: number;
}

export class GlobalQueryDto {
  @IsString() @IsNotEmpty() @MaxLength(200) q: string;
}

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  async everything(@CurrentUser() user: AuthUser, @Query() { q }: GlobalQueryDto) {
    return { success: true, data: await this.search.everything(user.tenantId, q) };
  }

  @AnyRole()
  @Post('candidates')
  async candidates(@CurrentUser() user: AuthUser, @Body() { query, limit }: CandidateQueryDto) {
    return { success: true, data: await this.search.candidates(user.tenantId, query, limit) };
  }
}
