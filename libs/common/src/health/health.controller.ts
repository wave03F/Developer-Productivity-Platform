import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../decorators/public.decorator';

/**
 * Lightweight liveness endpoint shared by every service.
 *
 * Returns only non-sensitive status fields so it is safe to expose publicly
 * (cloud platforms poll it for health checks). It is marked `@Public()` so it
 * is reachable on services that apply a global auth guard.
 *
 * Each service mounts this under its own global prefix, e.g. the auth service
 * exposes it at `/api/auth/health`.
 */
@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly serviceName =
    process.env.SERVICE_NAME || process.env.npm_package_name || 'service';

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness check' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  check() {
    return {
      status: 'ok',
      service: this.serviceName,
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
    };
  }
}
