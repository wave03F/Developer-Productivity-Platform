import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, ProjectRole } from '@devflow/common';
import { ProjectService } from './project.service';
import { Project } from '../entities/project.entity';
import { TeamMember } from '../entities/team-member.entity';

describe('ProjectService', () => {
  let service: ProjectService;
  let projectRepo: jest.Mocked<Repository<Project>>;
  let teamRepo: jest.Mocked<Repository<TeamMember>>;
  let kafkaProducer: jest.Mocked<KafkaProducerService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectService,
        {
          provide: getRepositoryToken(Project),
          useValue: {
            create: jest.fn((v) => v),
            save: jest.fn(),
            findOne: jest.fn(),
            findAndCount: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(TeamMember),
          useValue: { create: jest.fn((v) => v), save: jest.fn() },
        },
        {
          provide: KafkaProducerService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get(ProjectService);
    projectRepo = module.get(getRepositoryToken(Project));
    teamRepo = module.get(getRepositoryToken(TeamMember));
    kafkaProducer = module.get(KafkaProducerService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('create', () => {
    it('saves the project, registers the owner as OWNER, and emits PROJECT_CREATED', async () => {
      projectRepo.save.mockResolvedValue({
        id: 'proj-1',
        name: 'DevFlow API',
        ownerId: 'owner-1',
      } as Project);
      teamRepo.save.mockResolvedValue({} as TeamMember);

      const result = await service.create({
        name: 'DevFlow API',
        ownerId: 'owner-1',
      } as never);

      // Owner is added as a team member with the OWNER role.
      expect(teamRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'proj-1',
          userId: 'owner-1',
          role: ProjectRole.OWNER,
        }),
      );

      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.PROJECT_CREATED,
        { projectId: 'proj-1', name: 'DevFlow API', ownerId: 'owner-1' },
        'project-service',
      );
      expect(result.id).toBe('proj-1');
    });
  });

  describe('findOne', () => {
    it('returns the project with its members', async () => {
      const project = { id: 'proj-1', members: [] } as unknown as Project;
      projectRepo.findOne.mockResolvedValue(project);

      await expect(service.findOne('proj-1')).resolves.toBe(project);
      expect(projectRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'proj-1' },
        relations: ['members'],
      });
    });

    it('throws NotFoundException when the project does not exist', async () => {
      projectRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('soft-deletes the project and emits PROJECT_DELETED', async () => {
      const project = { id: 'proj-1', name: 'DevFlow API', active: true } as Project;
      projectRepo.findOne.mockResolvedValue(project);
      projectRepo.save.mockResolvedValue(project);

      await service.remove('proj-1');

      // Soft delete: active flag flipped, not a hard delete.
      expect(project.active).toBe(false);
      expect(projectRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ active: false }),
      );
      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.PROJECT_DELETED,
        { projectId: 'proj-1', name: 'DevFlow API' },
        'project-service',
      );
    });
  });
});
