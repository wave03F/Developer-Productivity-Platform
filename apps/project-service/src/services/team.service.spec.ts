import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, ProjectRole } from '@devflow/common';
import { TeamService } from './team.service';
import { TeamMember } from '../entities/team-member.entity';

describe('TeamService', () => {
  let service: TeamService;
  let teamRepo: jest.Mocked<Repository<TeamMember>>;
  let kafkaProducer: jest.Mocked<KafkaProducerService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamService,
        {
          provide: getRepositoryToken(TeamMember),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            create: jest.fn((v) => v),
            save: jest.fn(),
            remove: jest.fn(),
          },
        },
        {
          provide: KafkaProducerService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get(TeamService);
    teamRepo = module.get(getRepositoryToken(TeamMember));
    kafkaProducer = module.get(KafkaProducerService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('addMember', () => {
    it('adds a new member and emits MEMBER_ADDED', async () => {
      teamRepo.findOne.mockResolvedValue(null);
      teamRepo.save.mockResolvedValue({ id: 'tm-1' } as TeamMember);

      await service.addMember('proj-1', {
        userId: 'user-2',
        role: ProjectRole.MEMBER,
      });

      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.MEMBER_ADDED,
        { projectId: 'proj-1', userId: 'user-2', role: ProjectRole.MEMBER },
        'project-service',
      );
    });

    it('throws ConflictException when the user is already a member', async () => {
      teamRepo.findOne.mockResolvedValue({ id: 'tm-1' } as TeamMember);

      await expect(
        service.addMember('proj-1', { userId: 'user-2', role: ProjectRole.MEMBER }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(teamRepo.save).not.toHaveBeenCalled();
      expect(kafkaProducer.emit).not.toHaveBeenCalled();
    });
  });

  describe('updateRole', () => {
    it('throws NotFoundException when the member does not exist', async () => {
      teamRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updateRole('proj-1', 'user-2', { role: ProjectRole.ADMIN }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('removeMember', () => {
    it('removes the member and emits MEMBER_REMOVED', async () => {
      const member = { id: 'tm-1' } as TeamMember;
      teamRepo.findOne.mockResolvedValue(member);
      teamRepo.remove.mockResolvedValue(member);

      await service.removeMember('proj-1', 'user-2');

      expect(teamRepo.remove).toHaveBeenCalledWith(member);
      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.MEMBER_REMOVED,
        { projectId: 'proj-1', userId: 'user-2' },
        'project-service',
      );
    });

    it('throws NotFoundException when removing a non-existent member', async () => {
      teamRepo.findOne.mockResolvedValue(null);

      await expect(
        service.removeMember('proj-1', 'ghost'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(kafkaProducer.emit).not.toHaveBeenCalled();
    });
  });
});
