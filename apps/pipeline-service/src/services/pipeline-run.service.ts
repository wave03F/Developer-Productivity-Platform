import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PipelineRun } from '../entities/pipeline-run.entity';
import { PaginationDto, PaginatedResponseDto } from '@devflow/common';

@Injectable()
export class PipelineRunService {
  constructor(
    @InjectRepository(PipelineRun)
    private readonly runRepo: Repository<PipelineRun>,
  ) {}

  async findAll(pagination: PaginationDto) {
    const [items, total] = await this.runRepo.findAndCount({
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
      relations: ['steps'],
    });
    return new PaginatedResponseDto(items, total, pagination);
  }

  async findOne(id: string) {
    const run = await this.runRepo.findOne({
      where: { id },
      relations: ['steps', 'pipeline'],
    });
    if (!run) throw new NotFoundException(`Pipeline run ${id} not found`);
    return run;
  }

  async findByPipeline(pipelineId: string, pagination: PaginationDto) {
    const [items, total] = await this.runRepo.findAndCount({
      where: { pipelineId },
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
      relations: ['steps'],
    });
    return new PaginatedResponseDto(items, total, pagination);
  }
}
