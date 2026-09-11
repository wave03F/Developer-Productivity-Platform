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

    // Phase 3: kick off execution so build.* events flow to AI & notifications.
    await this.executeRun(savedRun.id, pipeline.projectId);

    return savedRun;
  }

  /**
   * Phase 3 — minimal execution engine.
   *
   * Moves a queued run through its lifecycle and emits `build.started` /
   * `build.finished` events. Downstream services react: ai-service analyzes
   * the run for anomalies and notification-service alerts the user.
   *
   * This is a simulated executor (no real runner) — the outcome is derived
   * from the run, and timing is recorded so anomaly detection has data.
   */
  async executeRun(runId: string, projectId: string): Promise<PipelineRun> {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) throw new NotFoundException(`Run ${runId} not found`);

    const startedAt = new Date();
    run.status = PipelineRunStatus.RUNNING;
    run.startedAt = startedAt;
    await this.runRepo.save(run);

    await this.kafkaProducer.emit(
      KafkaTopics.BUILD_STARTED,
      { runId: run.id, pipelineId: run.pipelineId, projectId },
      'pipeline-service',
    );

    // Simulated execution outcome (a real runner would report this).
    const outcome = await this.runSteps(run);

    const finishedAt = new Date();
    run.status = outcome.status;
    run.finishedAt = finishedAt;
    run.durationMs = finishedAt.getTime() - startedAt.getTime();
    const savedRun = await this.runRepo.save(run);

    await this.kafkaProducer.emit(
      KafkaTopics.BUILD_FINISHED,
      {
        runId: savedRun.id,
        pipelineId: savedRun.pipelineId,
        projectId,
        status: outcome.status === PipelineRunStatus.SUCCESS ? 'success' : 'failed',
        duration: savedRun.durationMs,
        triggeredBy: savedRun.triggeredBy,
      },
      'pipeline-service',
    );

    this.logger.log(
      `Run ${savedRun.id} finished: ${outcome.status} (${savedRun.durationMs}ms)`,
    );
    return savedRun;
  }

  /**
   * Simulated step runner. Isolated so it can be stubbed in tests and later
   * swapped for a real executor without touching the event-emitting logic.
   */
  protected async runSteps(
    _run: PipelineRun,
  ): Promise<{ status: PipelineRunStatus }> {
    return { status: PipelineRunStatus.SUCCESS };
  }
}
