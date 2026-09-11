import { IsString, IsUUID, IsOptional, IsUrl } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateReviewDto {
  @ApiProperty({ description: 'Project ID' })
  @IsUUID()
  projectId!: string;

  @ApiProperty({ example: '42' })
  @IsString()
  prNumber!: string;

  @ApiPropertyOptional({ example: 'https://github.com/org/repo/pull/42' })
  @IsOptional()
  @IsUrl()
  prUrl?: string;

  @ApiProperty({ description: 'Git diff content', example: '--- a/file.ts\n+++ b/file.ts\n@@ -1,3 +1,4 @@\n+import { Logger } from..."' })
  @IsString()
  diffContent!: string;
}
