import { IsString, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SummarizeLogDto {
  @ApiProperty({ description: 'Error log content to summarize' })
  @IsString()
  logContent!: string;

  @ApiPropertyOptional({ description: 'Context about where this log came from' })
  @IsOptional()
  @IsString()
  context?: string;
}
