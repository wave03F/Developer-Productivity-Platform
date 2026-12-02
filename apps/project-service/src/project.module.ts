import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@devflow/database';
import { KafkaModule } from '@devflow/kafka';
import { HealthController, CryptoService } from '@devflow/common';
import { Project } from './entities/project.entity';
import { TeamMember } from './entities/team-member.entity';
import { ProjectController } from './controllers/project.controller';
import { TeamController } from './controllers/team.controller';
import { ProjectService } from './services/project.service';
import { TeamService } from './services/team.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule.forRoot({
      database: 'devflow_project',
      entities: [Project, TeamMember],
    }),
    TypeOrmModule.forFeature([Project, TeamMember]),
    KafkaModule.forRoot(),
  ],
  controllers: [ProjectController, TeamController, HealthController],
  providers: [ProjectService, TeamService, CryptoService],
})
export class ProjectModule {}
