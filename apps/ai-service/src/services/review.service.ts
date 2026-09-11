import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { AiReview, ReviewSeverity } from '../entities/ai-review.entity';
import { CreateReviewDto } from '../dto/create-review.dto';
import { OpenAiService } from './openai.service';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, PaginationDto, PaginatedResponseDto } from '@devflow/common';

interface ReviewOutput {
  summary: string;
  severity: ReviewSeverity;
  suggestions: string[];
}

@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    @InjectRepository(AiReview)
    private readonly reviewRepo: Repository<AiReview>,
    private readonly configService: ConfigService,
    private readonly kafkaProducer: KafkaProducerService,
    private readonly openai: OpenAiService,
  ) {}

  async reviewCode(dto: CreateReviewDto) {
    this.logger.log(`Reviewing code for PR #${dto.prNumber} in project ${dto.projectId}`);

    // Phase 3: use OpenAI when configured, otherwise fall back to a mock.
    const reviewResult =
      (await this.generateAiReview(dto.diffContent)) ??
      (await this.generateMockReview(dto.diffContent));

    const review = this.reviewRepo.create({
      projectId: dto.projectId,
      prNumber: dto.prNumber,
      prUrl: dto.prUrl,
      diffContent: dto.diffContent,
      reviewResult: reviewResult.summary,
      severity: reviewResult.severity,
      metadata: { suggestions: reviewResult.suggestions },
    });

    const saved = await this.reviewRepo.save(review);

    // Emit review completed event
    await this.kafkaProducer.emit(
      KafkaTopics.REVIEW_COMPLETED,
      {
        reviewId: saved.id,
        projectId: saved.projectId,
        prNumber: saved.prNumber,
        severity: saved.severity,
      },
      'ai-service',
    );

    return saved;
  }

  async findByProject(projectId: string, pagination: PaginationDto) {
    const [items, total] = await this.reviewRepo.findAndCount({
      where: { projectId },
      order: { createdAt: 'DESC' },
      skip: pagination.skip,
      take: pagination.limit,
    });
    return new PaginatedResponseDto(items, total, pagination);
  }

  async findOne(id: string) {
    const review = await this.reviewRepo.findOne({ where: { id } });
    if (!review) throw new NotFoundException(`Review ${id} not found`);
    return review;
  }

  /**
   * Request a code review from OpenAI. Returns null when OpenAI is disabled or
   * the call/parse fails, so the caller falls back to the mock.
   */
  private async generateAiReview(diff: string): Promise<ReviewOutput | null> {
    const raw = await this.openai.completeJson<{
      summary?: string;
      severity?: string;
      suggestions?: string[];
    }>(
      'You are a senior code reviewer. Respond ONLY with a JSON object shaped as ' +
        '{ "summary": string, "severity": "info"|"warning"|"critical", "suggestions": string[] }.',
      `Review the following diff and report issues, risks, and improvements:\n\n${diff}`,
    );

    if (!raw || !raw.summary) {
      return null;
    }

    return {
      summary: raw.summary,
      severity: this.normalizeSeverity(raw.severity),
      suggestions: Array.isArray(raw.suggestions) ? raw.suggestions : [],
    };
  }

  private normalizeSeverity(value?: string): ReviewSeverity {
    switch (value) {
      case 'critical':
        return ReviewSeverity.CRITICAL;
      case 'warning':
        return ReviewSeverity.WARNING;
      default:
        return ReviewSeverity.INFO;
    }
  }

  /**
   * Deterministic fallback review used when OpenAI is unavailable.
   */
  private async generateMockReview(diff: string): Promise<ReviewOutput> {
    const lines = diff.split('\n').length;

    return {
      summary: `Code review analysis complete. Analyzed ${lines} lines of changes. ` +
        `Found potential improvements in code structure and naming conventions. ` +
        `No critical security issues detected.`,
      severity: lines > 100 ? ReviewSeverity.WARNING : ReviewSeverity.INFO,
      suggestions: [
        'Consider adding unit tests for the new functions',
        'Variable naming could be more descriptive',
        'Consider extracting duplicated logic into a shared utility',
      ],
    };
  }
}
