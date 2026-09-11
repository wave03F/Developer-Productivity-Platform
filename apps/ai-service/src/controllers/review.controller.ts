import { Controller, Post, Get, Body, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ReviewService } from '../services/review.service';
import { CreateReviewDto } from '../dto/create-review.dto';
import { PaginationDto } from '@devflow/common';

@ApiTags('review')
@ApiBearerAuth()
@Controller('review')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post()
  @ApiOperation({ summary: 'Submit code diff for AI review' })
  async createReview(@Body() dto: CreateReviewDto) {
    return this.reviewService.reviewCode(dto);
  }

  @Get('project/:projectId')
  @ApiOperation({ summary: 'Get reviews for a project' })
  async findByProject(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.reviewService.findByProject(projectId, pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get review details' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewService.findOne(id);
  }
}
