import { IsUUID, IsEnum, IsString, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AnomalyType } from '../entities/ai-anomaly.entity';

export class CreateAnomalyDto {
  @ApiProperty({ description: 'Project ID' })
  @IsUUID()
  projectId!: string;

  @ApiProperty({ enum: AnomalyType })
  @IsEnum(AnomalyType)
  type!: AnomalyType;

  @ApiProperty({ example: 'Build taking 200% longer than average' })
  @IsString()
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  details?: Record<string, unknown>;
}
