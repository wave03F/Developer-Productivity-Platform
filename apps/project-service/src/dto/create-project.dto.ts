import { IsString, IsOptional, IsEnum, IsUUID, IsUrl, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateProjectDto {
  @ApiProperty({ example: 'DevFlow API' })
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'Main API service for the DevFlow platform' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'https://github.com/org/devflow-api' })
  @IsOptional()
  @IsUrl()
  gitUrl?: string;

  @ApiPropertyOptional({ enum: ['github', 'gitlab'], example: 'github' })
  @IsOptional()
  @IsEnum(['github', 'gitlab'])
  gitProvider?: string;

  @ApiProperty({ description: 'Owner user ID' })
  @IsUUID()
  ownerId!: string;

  @ApiPropertyOptional({ description: 'Project settings (JSON)' })
  @IsOptional()
  settings?: Record<string, unknown>;
}
