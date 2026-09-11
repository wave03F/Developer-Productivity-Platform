import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PipelineService } from '../services/pipeline.service';
import { CreatePipelineDto } from '../dto/create-pipeline.dto';
import { UpdatePipelineDto } from '../dto/update-pipeline.dto';
import { PaginationDto } from '@devflow/common';

@ApiTags('pipelines')
@ApiBearerAuth()
@Controller()
export class PipelineController {
  constructor(private readonly pipelineService: PipelineService) {}

  @Post()
  @ApiOperation({ summary: 'Create pipeline' })
  async create(@Body() dto: CreatePipelineDto) {
    return this.pipelineService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List pipelines' })
  async findAll(@Query() pagination: PaginationDto) {
    return this.pipelineService.findAll(pagination);
  }

  @Get('project/:projectId')
  @ApiOperation({ summary: 'Get pipelines by project' })
  async findByProject(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.pipelineService.findByProject(projectId, pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get pipeline by ID' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.pipelineService.findOne(id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update pipeline' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePipelineDto) {
    return this.pipelineService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete pipeline' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.pipelineService.remove(id);
  }

  @Post(':id/trigger')
  @ApiOperation({ summary: 'Manually trigger pipeline' })
  async trigger(@Param('id', ParseUUIDPipe) id: string) {
    return this.pipelineService.trigger(id);
  }
}
