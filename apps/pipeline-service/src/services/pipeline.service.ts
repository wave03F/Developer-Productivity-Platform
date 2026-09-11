import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Pipeline } from '../entities/pipeline.entity';
import { PipelineRun, PipelineRunStatus, TriggerType } from '../entities/pipeline-run.entity';
import { CreatePipelineDto } from '../dto/create-pipeline.dto';
import { UpdatePipelineDto } from '../dto/update-pipeline.dto';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, PaginationDto, PaginatedResponseDto } from '@devflow/common';

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);

  constructor(
    @InjectRepository(Pipeline)
    private readonly pipelineRepo: Repository<Pipeline>,
    @InjectRepository(PipelineRun)
    private readonly runRepo: Repository<PipelineRun>,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  async create(dto: CreatePipelineDto) {
    const pipeline = this.pipelineRepo.create({
      name: dto.name,
      projectId: dto.projectId,
      yamlConfig: dto.yamlConfig,
      settings: dto.settings || {},
    });

    const saved = await this.pipelineRepo.save(pipeline);

    await this.kafkaProducer.emit(
      KafkaTopics.PIPELINE_CREATED,
      { pipelineId: saved.id, projectId: saved.projectId, name: saved.name },
      'pipeline-service',
    );

    this.logger.log(`Pipeline created: ${saved.name} (${saved.id})`);
    return saved;
  }

  async findAll(pagination: PaginationDto) {
    const [items, total] = await this.pipelineRepo.findAndCount({
      where: { active: true },
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
    });
    return new PaginatedResponseDto(items, total, pagination);
  }

  async findByProject(projectId: string, pagination: PaginationDto) {
    const [items, total] = await this.pipelineRepo.findAndCount({
      where: { projectId, active: true },
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
    });
    return new PaginatedResponseDto(items, total, pagination);
  }

  async findOne(id: string) {
    const pipeline = await this.pipelineRepo.findOne({
      where: { id },
      relations: ['runs'],
    });
    if (!pipeline) throw new NotFoundException(`Pipeline ${id} not found`);
    return pipeline;
  }

  async update(id: string, dto: UpdatePipelineDto) {
    const pipeline = await this.findOne(id);
    Object.assign(pipeline, dto);
    return this.pipelineRepo.save(pipeline);
  }

  async remove(id: string) {
    const pipeline = await this.findOne(id);
    pipeline.active = false;
    await this.pipelineRepo.save(pipeline);
  }

  async trigger(id: string) {
    const pipeline = await this.findOne(id);

    const run = this.runRepo.create({
      pipelineId: pipeline.id,
      status: PipelineRunStatus.QUEUED,
      triggerType: TriggerType.MANUAL,
    });

    const savedRun = await this.runRepo.save(run);

    await this.kafkaProducer.emit(
      KafkaTopics.PIPELINE_TRIGGERED,
      {
        runId: savedRun.id,
        pipelineId: pipeline.id,
        projectId: pipeline.projectId,
        trigger: 'manual',
      },
      'pipeline-service',
    );

    this.logger.log(`Pipeline triggered: ${pipeline.name} → run ${savedRun.id}`);
    return savedRun;
  }
}
