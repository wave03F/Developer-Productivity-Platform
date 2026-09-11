import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiAnomaly, AnomalyType } from '../entities/ai-anomaly.entity';
import { CreateAnomalyDto } from '../dto/create-anomaly.dto';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, PaginationDto, PaginatedResponseDto } from '@devflow/common';

@Injectable()
export class AnomalyService {
  private readonly logger = new Logger(AnomalyService.name);

  constructor(
    @InjectRepository(AiAnomaly)
    private readonly anomalyRepo: Repository<AiAnomaly>,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  async create(dto: CreateAnomalyDto) {
    const anomaly = this.anomalyRepo.create({
      ...dto,
      confidenceScore: 0.85, // Mock score for Phase 1
    });

    const saved = await this.anomalyRepo.save(anomaly);

    // Alert the system via Kafka
    await this.kafkaProducer.emit(
      KafkaTopics.ANOMALY_DETECTED,
      {
        anomalyId: saved.id,
        projectId: saved.projectId,
        type: saved.type,
        description: saved.description,
      },
      'ai-service',
    );

    return saved;
  }

  async findByProject(projectId: string, pagination: PaginationDto) {
    const [items, total] = await this.anomalyRepo.findAndCount({
      where: { projectId },
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
    });
    return new PaginatedResponseDto(items, total, pagination);
  }

  async resolve(id: string) {
    const anomaly = await this.anomalyRepo.findOne({ where: { id } });
    if (!anomaly) throw new NotFoundException(`Anomaly ${id} not found`);

    anomaly.resolved = true;
    return this.anomalyRepo.save(anomaly);
  }

  /**
   * Internal method to analyze build duration (called via Kafka consumer)
   */
  async analyzeBuildDuration(projectId: string, runId: string, durationMs: number) {
    this.logger.log(`Analyzing build duration for project ${projectId}, run ${runId}: ${durationMs}ms`);

    // In Reality (Phase 3): Compare with historical mean from DB
    const average = 300000; // Mock 5 mins
    if (durationMs > average * 2) {
      await this.create({
        projectId,
        type: AnomalyType.BUILD_DURATION,
        description: `Build duration (${Math.round(durationMs/1000)}s) is significantly higher than average (${Math.round(average/1000)}s)`,
        details: { runId, actual: durationMs, average },
      });
    }
  }
}
