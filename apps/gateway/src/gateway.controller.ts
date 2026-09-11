import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('gateway')
@Controller()
export class GatewayController {
  @Get('health')
  @ApiOperation({ summary: 'Health check' })
  @ApiResponse({ status: 200, description: 'Gateway is healthy' })
  healthCheck() {
    return {
      status: 'ok',
      service: 'api-gateway',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }

  @Get('services')
  @ApiOperation({ summary: 'List available services' })
  @ApiResponse({ status: 200, description: 'Service registry' })
  getServices() {
    return {
      services: [
        { name: 'auth-service', status: 'active', port: 3001, prefix: '/api/auth' },
        { name: 'project-service', status: 'active', port: 3002, prefix: '/api/projects' },
        { name: 'pipeline-service', status: 'active', port: 3003, prefix: '/api/pipelines' },
        { name: 'ai-service', status: 'active', port: 3004, prefix: '/api/ai' },
        { name: 'notification-service', status: 'active', port: 3005, prefix: '/api/notifications' },
      ],
    };
  }
}
