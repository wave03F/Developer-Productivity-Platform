import { Injectable, ConflictException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TeamMember } from '../entities/team-member.entity';
import { AddMemberDto } from '../dto/add-member.dto';
import { UpdateMemberRoleDto } from '../dto/update-member-role.dto';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics } from '@devflow/common';

@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    @InjectRepository(TeamMember)
    private readonly teamMemberRepository: Repository<TeamMember>,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  async getMembers(projectId: string) {
    return this.teamMemberRepository.find({
      where: { projectId },
      order: { joinedAt: 'ASC' },
    });
  }

  async addMember(projectId: string, dto: AddMemberDto) {
    const existing = await this.teamMemberRepository.findOne({
      where: { projectId, userId: dto.userId },
    });

    if (existing) {
      throw new ConflictException('User is already a team member');
    }

    const member = this.teamMemberRepository.create({
      projectId,
      userId: dto.userId,
      role: dto.role,
    });

    const saved = await this.teamMemberRepository.save(member);

    await this.kafkaProducer.emit(
      KafkaTopics.MEMBER_ADDED,
      { projectId, userId: dto.userId, role: dto.role },
      'project-service',
    );

    this.logger.log(`Member added to project ${projectId}: ${dto.userId} as ${dto.role}`);
    return saved;
  }

  async updateRole(projectId: string, userId: string, dto: UpdateMemberRoleDto) {
    const member = await this.teamMemberRepository.findOne({
      where: { projectId, userId },
    });

    if (!member) {
      throw new NotFoundException('Team member not found');
    }

    member.role = dto.role;
    return this.teamMemberRepository.save(member);
  }

  async removeMember(projectId: string, userId: string) {
    const member = await this.teamMemberRepository.findOne({
      where: { projectId, userId },
    });

    if (!member) {
      throw new NotFoundException('Team member not found');
    }

    await this.teamMemberRepository.remove(member);

    await this.kafkaProducer.emit(
      KafkaTopics.MEMBER_REMOVED,
      { projectId, userId },
      'project-service',
    );

    this.logger.log(`Member removed from project ${projectId}: ${userId}`);
  }
}
