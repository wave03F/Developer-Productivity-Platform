import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { TeamService } from '../services/team.service';
import { AddMemberDto } from '../dto/add-member.dto';
import { UpdateMemberRoleDto } from '../dto/update-member-role.dto';

@ApiTags('teams')
@ApiBearerAuth()
@Controller(':projectId/team')
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get()
  @ApiOperation({ summary: 'List team members' })
  @ApiResponse({ status: 200, description: 'Team members list' })
  async getMembers(@Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.teamService.getMembers(projectId);
  }

  @Post()
  @ApiOperation({ summary: 'Add team member' })
  @ApiResponse({ status: 201, description: 'Member added' })
  @ApiResponse({ status: 409, description: 'User already a member' })
  async addMember(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() addMemberDto: AddMemberDto,
  ) {
    return this.teamService.addMember(projectId, addMemberDto);
  }

  @Put(':userId/role')
  @ApiOperation({ summary: 'Update member role' })
  @ApiResponse({ status: 200, description: 'Role updated' })
  async updateRole(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() updateRoleDto: UpdateMemberRoleDto,
  ) {
    return this.teamService.updateRole(projectId, userId, updateRoleDto);
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove team member' })
  @ApiResponse({ status: 204, description: 'Member removed' })
  async removeMember(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.teamService.removeMember(projectId, userId);
  }
}
