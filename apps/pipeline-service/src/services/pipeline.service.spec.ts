import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics } from '@devflow/common';
import { PipelineService } from './pipeline.service';
import { Pipeline } from '../entities/pipeline.entity';
import {
  PipelineRun,
  PipelineRunStatus,
  TriggerType,
} from '../entities/pipeline-run.entity';

describe('PipelineService', () => {
  let service: PipelineService;
  let pipelineRepo: jest.Mocked<Repository<Pipeline>>;
  let runRepo: jest.Mocked<Repository<PipelineRun>>;
  let kafkaProducer: jest.Mocked<KafkaProducerService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PipelineService,
        {
          provide: getRepositoryToken(Pipeline),
          useValue: {
            create: jest.fn((v) => v),
            save: jest.fn(),
            findOne: jest.fn(),
            findAndCount: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(PipelineRun),
          useValue: {
            create: jest.fn((v) => v),
            save: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: KafkaProducerService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get(PipelineService);
    pipelineRepo = module.get(getRepositoryToken(Pipeline));
    runRepo = module.get(getRepositoryToken(PipelineRun));
    kafkaProducer = module.get(KafkaProducerService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('create', () => {
    it('saves the pipeline and emits PIPELINE_CREATED', async () => {
      pipelineRepo.save.mockResolvedValue({
        id: 'pl-1',
        projectId: 'proj-1',
        name: 'CI',
      } as Pipeline);

      const result = await service.create({
        name: 'CI',
        projectId: 'proj-1',
        yamlConfig: 'steps: []',
      } as never);

      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.PIPELINE_CREATED,
        { pipelineId: 'pl-1', projectId: 'proj-1', name: 'CI' },
        'pipeline-service',
      );
      expect(result.id).toBe('pl-1');
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when the pipeline is missing', async () => {
      pipelineRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('trigger', () => {
    it('creates a QUEUED manual run, emits PIPELINE_TRIGGERED, then executes it', async () => {
      pipelineRepo.findOne.mockResolvedValue({
        id: 'pl-1',
        projectId: 'proj-1',
        name: 'CI',
      } as Pipeline);
      // First save = the queued run; executeRun re-loads and saves it again.
      runRepo.save.mockResolvedValue({ id: 'run-1' } as PipelineRun);
      runRepo.findOne.mockResolvedValue({
        id: 'run-1',
        pipelineId: 'pl-1',
      } as PipelineRun);

      const result = await service.trigger('pl-1');

      // A run is created in the QUEUED state with a MANUAL trigger.
      expect(runRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          pipelineId: 'pl-1',
          status: PipelineRunStatus.QUEUED,
          triggerType: TriggerType.MANUAL,
        }),
      );
      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.PIPELINE_TRIGGERED,
        expect.objectContaining({
          runId: 'run-1',
          pipelineId: 'pl-1',
          projectId: 'proj-1',
          trigger: 'manual',
        }),
        'pipeline-service',
      );
      // Execution runs, so build lifecycle events are emitted too.
      const emittedTopics = kafkaProducer.emit.mock.calls.map((c) => c[0]);
      expect(emittedTopics).toContain(KafkaTopics.BUILD_STARTED);
      expect(emittedTopics).toContain(KafkaTopics.BUILD_FINISHED);
      expect(result.id).toBe('run-1');
    });
  });

  describe('executeRun', () => {
    it('emits BUILD_STARTED then BUILD_FINISHED and records duration', async () => {
      runRepo.findOne.mockResolvedValue({
        id: 'run-1',
        pipelineId: 'pl-1',
      } as PipelineRun);
      runRepo.save.mockImplementation(async (r) => r as PipelineRun);

      const result = await service.executeRun('run-1', 'proj-1');

      const emittedTopics = kafkaProducer.emit.mock.calls.map((c) => c[0]);
      expect(emittedTopics).toEqual([
        KafkaTopics.BUILD_STARTED,
        KafkaTopics.BUILD_FINISHED,
      ]);

      // BUILD_FINISHED carries a success status and a numeric duration.
      const finishedPayload = kafkaProducer.emit.mock.calls.find(
        (c) => c[0] === KafkaTopics.BUILD_FINISHED,
      )?.[1] as { status: string; duration: number };
      expect(finishedPayload.status).toBe('success');
      expect(typeof finishedPayload.duration).toBe('number');

      expect(result.status).toBe(PipelineRunStatus.SUCCESS);
    });

    it('throws NotFoundException when the run does not exist', async () => {
      runRepo.findOne.mockResolvedValue(null);

      await expect(
        service.executeRun('ghost', 'proj-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
