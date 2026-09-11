import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { v4 as uuid } from 'uuid';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const { method, url, body } = request;
    const correlationId = request.headers['x-correlation-id'] || uuid();
    const now = Date.now();

    // Attach correlation ID to request for downstream use
    request.correlationId = correlationId;

    this.logger.log(
      `[${correlationId}] → ${method} ${url} ${body ? JSON.stringify(body).substring(0, 200) : ''}`,
    );

    return next.handle().pipe(
      tap({
        next: () => {
          const response = context.switchToHttp().getResponse();
          const duration = Date.now() - now;
          this.logger.log(
            `[${correlationId}] ← ${method} ${url} ${response.statusCode} ${duration}ms`,
          );
        },
        error: (error) => {
          const duration = Date.now() - now;
          this.logger.error(
            `[${correlationId}] ✗ ${method} ${url} ${error.status || 500} ${duration}ms — ${error.message}`,
          );
        },
      }),
    );
  }
}
