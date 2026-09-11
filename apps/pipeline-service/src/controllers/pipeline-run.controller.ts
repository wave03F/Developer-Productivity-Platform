import { Controller, Get, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PipelineRunService } from '../services/pipeline-run.service';
import { PaginationDto } from '@devflow/common';

@ApiTags('runs')
@ApiBearerAuth()
@Controller('runs')
export class PipelineRunController {
  constructor(private readonly runService: PipelineRunService) {}

  @Get()
  @ApiOperation({ summary: 'List all pipeline runs' })
  async findAll(@Query() pagination: PaginationDto) {
    return this.runService.findAll(pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get run details with steps' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.runService.findOne(id);
  }

  @Get('pipeline/:pipelineId')
  @ApiOperation({ summary: 'Get runs for a pipeline' })
  async findByPipeline(
    @Param('pipelineId', ParseUUIDPipe) pipelineId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.runService.findByPipeline(pipelineId, pagination);
  }
}
