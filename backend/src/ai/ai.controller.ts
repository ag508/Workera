import { Body, Controller, Get, Post } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AiService } from './ai.service';

export class GenerateJDDto {
  @IsString() @IsNotEmpty() @MaxLength(200) jobTitle: string;
  @IsOptional() @IsString() @MaxLength(200) company?: string;
  @IsOptional() @IsString() @MaxLength(200) location?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) skills?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) requirements?: string[];
}

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status() {
    return { success: true, data: { enabled: this.ai.isEnabled() } };
  }

  @Post('generate-jd')
  async generateJobDescription(@Body() dto: GenerateJDDto) {
    return { success: true, data: await this.ai.generateJobDescription(dto) };
  }
}
