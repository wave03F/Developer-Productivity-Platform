import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, ProjectRole, CryptoService } from '@devflow/common';
import { ProjectService } from './project.service';
import { Project } from '../entities/project.entity';
import { TeamMember } from '../entities/team-member.entity';

describe('ProjectService', () => {
  let service: ProjectService;
  let projectRepo: jest.Mocked<Repository<Project>>;
  let teamRepo: jest.Mocked<Repository<TeamMember>>;
  let kafkaProducer: jest.Mocked<KafkaProducerService>;
  let crypto: jest.Mocked<CryptoService>;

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
        {
          provide: CryptoService,
          useValue: {
            // Prefix-based fake so tests can assert encryption happened.
            encrypt: jest.fn((v) =>
              v === undefined || v === null || v === '' ? v : `enc(${v})`,
            ),
            decrypt: jest.fn((v) =>
              typeof v === 'string' && v.startsWith('enc(')
                ? v.slice(4, -1)
                : v,
            ),
            isEncrypted: jest.fn(
              (v) => typeof v === 'string' && v.startsWith('enc('),
            ),
            isEnabled: jest.fn(() => true),
          },
        },
      ],
    }).compile();

    service = module.get(ProjectService);
    projectRepo = module.get(getRepositoryToken(Project));
    teamRepo = module.get(getRepositoryToken(TeamMember));
    kafkaProducer = module.get(KafkaProducerService);
    crypto = module.get(CryptoService);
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

    it('encrypts gitToken before persisting and strips it from the response', async () => {
      projectRepo.save.mockImplementation(async (p) => ({
        id: 'proj-2',
        ...(p as object),
      }) as Project);
      teamRepo.save.mockResolvedValue({} as TeamMember);

      const result = await service.create({
        name: 'Repo',
        ownerId: 'owner-1',
        gitToken: 'ghp_secret',
      } as never);

      // Token was encrypted before being handed to the repository.
      expect(crypto.encrypt).toHaveBeenCalledWith('ghp_secret');
      expect(projectRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ gitToken: 'enc(ghp_secret)' }),
      );
      // Response never carries the token (encrypted or not).
      expect((result as unknown as Record<string, unknown>).gitToken).toBeUndefined();
    });
  });

  describe('git token handling', () => {
    it('getDecryptedGitToken returns the decrypted value', async () => {
      projectRepo.findOne.mockResolvedValue({
        id: 'proj-1',
        gitToken: 'enc(ghp_secret)',
      } as Project);

      await expect(service.getDecryptedGitToken('proj-1')).resolves.toBe(
        'ghp_secret',
      );
      expect(crypto.decrypt).toHaveBeenCalledWith('enc(ghp_secret)');
    });

    it('findOne strips gitToken from the returned entity', async () => {
      projectRepo.findOne.mockResolvedValue({
        id: 'proj-1',
        gitToken: 'enc(ghp_secret)',
        members: [],
      } as unknown as Project);

      const result = await service.findOne('proj-1');
      expect((result as unknown as Record<string, unknown>).gitToken).toBeUndefined();
    });

    it('update re-encrypts a newly provided gitToken', async () => {
      projectRepo.findOne.mockResolvedValue({
        id: 'proj-1',
        gitToken: 'enc(old)',
        members: [],
      } as unknown as Project);
      projectRepo.save.mockImplementation(async (p) => p as Project);

      await service.update('proj-1', { gitToken: 'ghp_new' } as never);

      expect(crypto.encrypt).toHaveBeenCalledWith('ghp_new');
      expect(projectRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ gitToken: 'enc(ghp_new)' }),
      );
    });

    it('update leaves the stored token untouched when none is provided', async () => {
      projectRepo.findOne.mockResolvedValue({
        id: 'proj-1',
        gitToken: 'enc(old)',
        members: [],
      } as unknown as Project);
      projectRepo.save.mockImplementation(async (p) => p as Project);

      await service.update('proj-1', { name: 'Renamed' } as never);

      expect(projectRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ gitToken: 'enc(old)', name: 'Renamed' }),
      );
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

