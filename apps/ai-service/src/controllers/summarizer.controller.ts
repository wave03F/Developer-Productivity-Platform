import { Controller, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SummarizerService } from '../services/summarizer.service';
import { SummarizeLogDto } from '../dto/summarize-log.dto';

@ApiTags('summarizer')
@ApiBearerAuth()
@Controller('summarize')
export class SummarizerController {
  constructor(private readonly summarizerService: SummarizerService) {}

  @Post()
  @ApiOperation({ summary: 'Summarize error logs using AI' })
  async summarize(@Body() dto: SummarizeLogDto) {
    return this.summarizerService.summarize(dto);
  }
}
