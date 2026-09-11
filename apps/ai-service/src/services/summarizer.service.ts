import { Injectable, Logger } from '@nestjs/common';
import { SummarizeLogDto } from '../dto/summarize-log.dto';
import { OpenAiService } from './openai.service';

interface SummaryOutput {
  text: string;
  causes: string[];
  fixes: string[];
  severity: string;
}

@Injectable()
export class SummarizerService {
  private readonly logger = new Logger(SummarizerService.name);

  constructor(private readonly openai: OpenAiService) {}

  async summarize(dto: SummarizeLogDto) {
    this.logger.log(`Summarizing error log (${dto.logContent.length} chars)`);

    // Phase 3: use OpenAI when configured, otherwise fall back to a mock.
    const summary =
      (await this.generateAiSummary(dto)) ??
      this.generateMockSummary(dto.logContent);

    return {
      originalLength: dto.logContent.length,
      summary: summary.text,
      possibleCauses: summary.causes,
      suggestedFixes: summary.fixes,
      severity: summary.severity,
    };
  }

  /**
   * Request a log summary from OpenAI. Returns null when OpenAI is disabled or
   * the call/parse fails, so the caller falls back to the mock.
   */
  private async generateAiSummary(
    dto: SummarizeLogDto,
  ): Promise<SummaryOutput | null> {
    const raw = await this.openai.completeJson<{
      text?: string;
      causes?: string[];
      fixes?: string[];
      severity?: string;
    }>(
      'You analyze application error logs. Respond ONLY with a JSON object shaped as ' +
        '{ "text": string, "causes": string[], "fixes": string[], "severity": "info"|"warning"|"critical" }.',
      `${dto.context ? `Context: ${dto.context}\n\n` : ''}Summarize this error log:\n\n${dto.logContent}`,
    );

    if (!raw || !raw.text) {
      return null;
    }

    return {
      text: raw.text,
      causes: Array.isArray(raw.causes) ? raw.causes : [],
      fixes: Array.isArray(raw.fixes) ? raw.fixes : [],
      severity: raw.severity ?? 'info',
    };
  }

  private generateMockSummary(log: string): SummaryOutput {
    const hasError = log.toLowerCase().includes('error');
    const hasTimeout = log.toLowerCase().includes('timeout');
    const hasOOM = log.toLowerCase().includes('out of memory');

    return {
      text: `Error log analysis: The log contains ${log.split('\n').length} lines. ` +
        `${hasError ? 'Runtime errors detected. ' : ''}` +
        `${hasTimeout ? 'Timeout issues found. ' : ''}` +
        `${hasOOM ? 'Memory issues detected. ' : ''}` +
        `Review the highlighted sections for more details.`,
      causes: [
        ...(hasError ? ['Unhandled exception in application code'] : []),
        ...(hasTimeout ? ['Network or database connection timeout'] : []),
        ...(hasOOM ? ['Memory leak or insufficient container memory'] : []),
        'Check recent code changes for potential regressions',
      ],
      fixes: [
        'Check stack trace for the root cause',
        'Review recent deployments',
        'Verify environment variables and configurations',
      ],
      severity: hasOOM ? 'critical' : hasError ? 'warning' : 'info',
    };
  }
}
