import { IsString, IsUUID, IsOptional, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreatePipelineDto {
  @ApiProperty({ example: 'CI Pipeline' })
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ description: 'Project ID' })
  @IsUUID()
  projectId!: string;

  @ApiProperty({
    description: 'Pipeline YAML configuration',
    example: 'name: CI\ntrigger:\n  branches: [main]\nstages:\n  - name: build\n    steps:\n      - name: Install\n        run: npm ci',
  })
  @IsString()
  yamlConfig!: string;

  @ApiPropertyOptional()
  @IsOptional()
  settings?: Record<string, unknown>;
}
