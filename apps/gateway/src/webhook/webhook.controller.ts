import {
  Controller,
  Post,
  Body,
  Headers,
  Req,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';
import {
  WebhookService,
  GitPullRequestPayload,
  GitPushPayload,
} from './webhook.service';

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhookController {
  constructor(private readonly webhookService: WebhookService) {}

  @Post('pull-request')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Receive a pull-request webhook (emits pr.opened)' })
  @ApiResponse({ status: 202, description: 'Event accepted' })
  @ApiResponse({ status: 401, description: 'Invalid signature' })
  async pullRequest(
    @Body() payload: GitPullRequestPayload,
    @Headers('x-hub-signature-256') signature: string,
    @Req() req: Request,
  ) {
    this.assertSignature(req, signature);

    // Only "opened"/"reopened" actions trigger a review.
    if (!payload.action || ['opened', 'reopened'].includes(payload.action)) {
      await this.webhookService.handlePullRequestOpened(payload);
    }
    return { accepted: true };
  }

  @Post('push')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Receive a push webhook (emits push.received)' })
  @ApiResponse({ status: 202, description: 'Event accepted' })
  @ApiResponse({ status: 401, description: 'Invalid signature' })
  async push(
    @Body() payload: GitPushPayload,
    @Headers('x-hub-signature-256') signature: string,
    @Req() req: Request,
  ) {
    this.assertSignature(req, signature);
    await this.webhookService.handlePush(payload);
    return { accepted: true };
  }

  private assertSignature(req: Request, signature?: string): void {
    // `rawBody` is populated by the body-parser verify hook in main.ts.
    const rawBody =
      (req as Request & { rawBody?: string }).rawBody ??
      JSON.stringify(req.body ?? {});
    if (!this.webhookService.verifySignature(rawBody, signature)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
  }
}
