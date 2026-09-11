import { Controller, Post, Get, Body, Param, Query, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnomalyService } from '../services/anomaly.service';
import { CreateAnomalyDto } from '../dto/create-anomaly.dto';
import { PaginationDto } from '@devflow/common';

@ApiTags('anomaly')
@ApiBearerAuth()
@Controller('anomaly')
export class AnomalyController {
  constructor(private readonly anomalyService: AnomalyService) {}

  @Post()
  @ApiOperation({ summary: 'Report a detected anomaly' })
  async create(@Body() dto: CreateAnomalyDto) {
    return this.anomalyService.create(dto);
  }

  @Get('project/:projectId')
  @ApiOperation({ summary: 'Get anomalies for a project' })
  async findByProject(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.anomalyService.findByProject(projectId, pagination);
  }

  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Mark anomaly as resolved' })
  async resolve(@Param('id', ParseUUIDPipe) id: string) {
    return this.anomalyService.resolve(id);
  }
}
