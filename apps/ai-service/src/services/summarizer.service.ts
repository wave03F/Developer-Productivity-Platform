import { Injectable, Logger } from '@nestjs/common';
import { SummarizeLogDto } from '../dto/summarize-log.dto';

@Injectable()
export class SummarizerService {
  private readonly logger = new Logger(SummarizerService.name);

  async summarize(dto: SummarizeLogDto) {
    this.logger.log(`Summarizing error log (${dto.logContent.length} chars)`);

    // Phase 3: Replace with OpenAI API call
    const summary = this.generateMockSummary(dto.logContent);

    return {
      originalLength: dto.logContent.length,
      summary: summary.text,
      possibleCauses: summary.causes,
      suggestedFixes: summary.fixes,
      severity: summary.severity,
    };
  }

  private generateMockSummary(log: string) {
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
