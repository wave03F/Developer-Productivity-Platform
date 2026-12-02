import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../entities/project.entity';
import { TeamMember } from '../entities/team-member.entity';
import { CreateProjectDto } from '../dto/create-project.dto';
import { UpdateProjectDto } from '../dto/update-project.dto';
import { KafkaProducerService } from '@devflow/kafka';
import {
  KafkaTopics,
  PaginationDto,
  PaginatedResponseDto,
  ProjectRole,
  CryptoService,
} from '@devflow/common';

@Injectable()
export class ProjectService {
  private readonly logger = new Logger(ProjectService.name);

  constructor(
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(TeamMember)
    private readonly teamMemberRepository: Repository<TeamMember>,
    private readonly kafkaProducer: KafkaProducerService,
    private readonly crypto: CryptoService,
  ) {}

  /**
   * Removes the sensitive `gitToken` from an entity before it is returned to
   * a client. The token is only ever used server-side (e.g. to clone a repo),
   * so it must never appear in API responses.
   */
  private sanitize<T extends Project>(project: T): T {
    if (project && 'gitToken' in project) {
      // Return a shallow copy without the token rather than mutating the
      // managed entity instance.
      const { gitToken: _gitToken, ...rest } = project;
      return rest as unknown as T;
    }
    return project;
  }

  async create(dto: CreateProjectDto) {
    const project = this.projectRepository.create({
      name: dto.name,
      description: dto.description,
      gitUrl: dto.gitUrl,
      gitProvider: dto.gitProvider,
      gitToken: this.crypto.encrypt(dto.gitToken) ?? undefined,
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

    return this.sanitize(savedProject);
  }

  async findAll(pagination: PaginationDto) {
    const [projects, total] = await this.projectRepository.findAndCount({
      where: { active: true },
      relations: ['members'],
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
    });

    return new PaginatedResponseDto(
      projects.map((p) => this.sanitize(p)),
      total,
      pagination,
    );
  }

  /**
   * Internal lookup that returns the full managed entity (including the
   * encrypted `gitToken`). Not exposed to controllers.
   */
  private async findRaw(id: string) {
    const project = await this.projectRepository.findOne({
      where: { id },
      relations: ['members'],
    });

    if (!project) {
      throw new NotFoundException(`Project ${id} not found`);
    }

    return project;
  }

  async findOne(id: string) {
    const project = await this.findRaw(id);
    return this.sanitize(project);
  }

  /**
   * Returns the decrypted git token for a project, for server-side use only
   * (e.g. cloning a repository). Never expose this via a controller.
   */
  async getDecryptedGitToken(id: string): Promise<string | null | undefined> {
    const project = await this.findRaw(id);
    return this.crypto.decrypt(project.gitToken);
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
    return new PaginatedResponseDto(
      projects.map((p) => this.sanitize(p)),
      total,
      pagination,
    );
  }

  async update(id: string, dto: UpdateProjectDto) {
    const project = await this.findRaw(id);

    // Encrypt a newly provided git token; omit the field entirely when the
    // caller did not send one so the stored value is preserved.
    const { gitToken, ...rest } = dto;
    Object.assign(project, rest);
    if (gitToken !== undefined) {
      project.gitToken = this.crypto.encrypt(gitToken) ?? (undefined as never);
    }

    const updated = await this.projectRepository.save(project);

    await this.kafkaProducer.emit(
      KafkaTopics.PROJECT_UPDATED,
      // Never emit the raw token on the event bus.
      { projectId: id, changes: rest },
      'project-service',
    );

    return this.sanitize(updated);
  }

  async remove(id: string) {
    const project = await this.findRaw(id);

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
