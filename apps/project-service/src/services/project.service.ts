import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../entities/project.entity';
import { TeamMember } from '../entities/team-member.entity';
import { CreateProjectDto } from '../dto/create-project.dto';
import { UpdateProjectDto } from '../dto/update-project.dto';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, PaginationDto, PaginatedResponseDto, ProjectRole } from '@devflow/common';

@Injectable()
export class ProjectService {
  private readonly logger = new Logger(ProjectService.name);

  constructor(
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(TeamMember)
    private readonly teamMemberRepository: Repository<TeamMember>,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  async create(dto: CreateProjectDto) {
    const project = this.projectRepository.create({
      name: dto.name,
      description: dto.description,
      gitUrl: dto.gitUrl,
      gitProvider: dto.gitProvider,
      ownerId: dto.ownerId,
      settings: dto.settings || {},
    });

    const savedProject = await this.projectRepository.save(project);

    // Add owner as team member
    const ownerMember = this.teamMemberRepository.create({
      projectId: savedProject.id,
      userId: dto.ownerId,
      role: ProjectRole.OWNER,
    });
    await this.teamMemberRepository.save(ownerMember);

    // Emit Kafka event
    await this.kafkaProducer.emit(
      KafkaTopics.PROJECT_CREATED,
      {
        projectId: savedProject.id,
        name: savedProject.name,
        ownerId: savedProject.ownerId,
      },
      'project-service',
    );

    this.logger.log(`Project created: ${savedProject.name} (${savedProject.id})`);

    return savedProject;
  }

  async findAll(pagination: PaginationDto) {
    const [projects, total] = await this.projectRepository.findAndCount({
      where: { active: true },
      relations: ['members'],
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
    });

    return new PaginatedResponseDto(projects, total, pagination);
  }

  async findOne(id: string) {
    const project = await this.projectRepository.findOne({
      where: { id },
      relations: ['members'],
    });

    if (!project) {
      throw new NotFoundException(`Project ${id} not found`);
    }

    return project;
  }

  async findByUser(userId: string, pagination: PaginationDto) {
    const qb = this.projectRepository
      .createQueryBuilder('project')
      .leftJoinAndSelect('project.members', 'member')
      .where('project.ownerId = :userId', { userId })
      .orWhere('member.userId = :userId', { userId })
      .andWhere('project.active = true')
      .orderBy('project.createdAt', 'DESC')
      .skip(pagination.skip)
      .take(pagination.limit);

    const [projects, total] = await qb.getManyAndCount();
    return new PaginatedResponseDto(projects, total, pagination);
  }

  async update(id: string, dto: UpdateProjectDto) {
    const project = await this.findOne(id);

    Object.assign(project, dto);
    const updated = await this.projectRepository.save(project);

    await this.kafkaProducer.emit(
      KafkaTopics.PROJECT_UPDATED,
      { projectId: id, changes: dto },
      'project-service',
    );

    return updated;
  }

  async remove(id: string) {
    const project = await this.findOne(id);

    // Soft delete
    project.active = false;
    await this.projectRepository.save(project);

    await this.kafkaProducer.emit(
      KafkaTopics.PROJECT_DELETED,
      { projectId: id, name: project.name },
      'project-service',
    );

    this.logger.log(`Project deleted: ${project.name} (${id})`);
  }
}
