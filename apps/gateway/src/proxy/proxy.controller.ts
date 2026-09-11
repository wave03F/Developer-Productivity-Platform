import {
  Controller,
  All,
  Req,
  Res,
  Param,
  Logger,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { Request, Response } from 'express';
import { IncomingHttpHeaders } from 'http';
import { AxiosError, Method } from 'axios';
import { firstValueFrom } from 'rxjs';
import { ProxyService } from './proxy.service';

@Controller()
export class ProxyController {
  private readonly logger = new Logger(ProxyController.name);

  constructor(
    private readonly proxyService: ProxyService,
    private readonly httpService: HttpService,
  ) {}

  @All(':service/*')
  async proxyRequest(
    @Param('service') service: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const serviceUrl = this.proxyService.getServiceUrl(service);

    if (!serviceUrl) {
      throw new HttpException(
        `Service '${service}' not found`,
        HttpStatus.BAD_GATEWAY,
      );
    }

    // Build target URL: forward the remaining path
    const targetPath = req.url.replace(`/api/${service}`, '');
    const targetUrl = `${serviceUrl}/api/${service}${targetPath}`;

    this.logger.debug(`Proxying ${req.method} ${req.url} → ${targetUrl}`);

    try {
      const response = await firstValueFrom(
        this.httpService.request({
          method: req.method as Method,
          url: targetUrl,
          data: req.body,
          headers: {
            ...this.filterHeaders(req.headers),
            'x-forwarded-for': req.ip,
            'x-forwarded-host': req.hostname,
          },
          params: req.query,
          validateStatus: () => true, // Don't throw on non-2xx
        }),
      );

      // Forward response headers
      const responseHeaders = response.headers;
      Object.keys(responseHeaders).forEach((key) => {
        res.setHeader(key, responseHeaders[key]);
      });

      res.status(response.status).json(response.data);
    } catch (error: unknown) {
      const axiosError = error as AxiosError;
      this.logger.error(`Proxy error for ${service}: ${axiosError.message}`);

      if (axiosError.code === 'ECONNREFUSED') {
        throw new HttpException(
          `Service '${service}' is unavailable`,
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      throw new HttpException(
        axiosError.message || 'Proxy error',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  private filterHeaders(headers: IncomingHttpHeaders): Record<string, string> {
    const filtered: Record<string, string> = {};
    const allowedHeaders = [
      'authorization',
      'content-type',
      'accept',
      'x-correlation-id',
      'x-request-id',
      'user-agent',
    ];

    allowedHeaders.forEach((header) => {
      const value = headers[header];
      if (value) {
        filtered[header] = Array.isArray(value) ? value.join(', ') : value;
      }
    });

    return filtered;
  }
}
