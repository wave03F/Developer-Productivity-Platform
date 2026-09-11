import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

/**
 * Thin wrapper around the OpenAI Chat Completions API.
 *
 * Phase 3: when `OPENAI_API_KEY` is configured, callers get real completions.
 * Otherwise (dev/test/CI) the service reports itself as disabled so callers can
 * fall back to deterministic mock output. Any API error also yields `null`, so
 * a provider outage never breaks the review/summary flow.
 */
@Injectable()
export class OpenAiService {
  private readonly logger = new Logger(OpenAiService.name);
  private readonly client: OpenAI | null;
  private readonly model: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    this.model = this.configService.get<string>('OPENAI_MODEL', 'gpt-4o');

    if (apiKey && !apiKey.startsWith('sk-your')) {
      this.client = new OpenAI({ apiKey });
      this.logger.log(`OpenAI enabled (model: ${this.model})`);
    } else {
      this.client = null;
      this.logger.warn(
        'OPENAI_API_KEY not configured — AI features use mock output (dev mode)',
      );
    }
  }

  /** True when a real OpenAI client is available. */
  get isEnabled(): boolean {
    return this.client !== null;
  }

  /**
   * Request a JSON object completion. Returns the parsed object, or `null` when
   * OpenAI is disabled or the call fails — callers should fall back to a mock.
   */
  async completeJson<T>(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<T | null> {
    if (!this.client) {
      return null;
    }

    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        return null;
      }
      return JSON.parse(content) as T;
    } catch (error) {
      this.logger.error(`OpenAI request failed, falling back to mock: ${error}`);
      return null;
    }
  }
}
