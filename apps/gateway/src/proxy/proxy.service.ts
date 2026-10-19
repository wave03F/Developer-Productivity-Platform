import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ServiceConfig {
  name: string;
  url: string;
  prefix: string;
}

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);
  private readonly services: Map<string, ServiceConfig> = new Map();

  constructor(private readonly configService: ConfigService) {
    this.registerServices();
  }

  private registerServices() {
    // Each downstream service's host comes from a *_SERVICE_HOST env var,
    // defaulting to localhost for local (non-container) development. In Docker
    // Compose / the cloud, set these to the service name or hostname
    // (e.g. AUTH_SERVICE_HOST=auth-service).
    const services: ServiceConfig[] = [
      {
        name: 'auth-service',
        url: this.buildServiceUrl('AUTH_SERVICE_HOST', 'AUTH_SERVICE_PORT', 3001),
        prefix: 'auth',
      },
      {
        name: 'project-service',
        url: this.buildServiceUrl('PROJECT_SERVICE_HOST', 'PROJECT_SERVICE_PORT', 3002),
        prefix: 'projects',
      },
      {
        name: 'pipeline-service',
        url: this.buildServiceUrl('PIPELINE_SERVICE_HOST', 'PIPELINE_SERVICE_PORT', 3003),
        prefix: 'pipelines',
      },
      {
        name: 'ai-service',
        url: this.buildServiceUrl('AI_SERVICE_HOST', 'AI_SERVICE_PORT', 3004),
        prefix: 'ai',
      },
      {
        name: 'notification-service',
        url: this.buildServiceUrl(
          'NOTIFICATION_SERVICE_HOST',
          'NOTIFICATION_SERVICE_PORT',
          3005,
        ),
        prefix: 'notifications',
      },
    ];

    services.forEach((service) => {
      this.services.set(service.prefix, service);
      this.logger.log(`Registered service: ${service.name} → ${service.url}`);
    });
  }

  /**
   * Build a downstream service URL from a host env var (default localhost) and
   * a port env var (with a numeric fallback).
   */
  private buildServiceUrl(
    hostEnv: string,
    portEnv: string,
    defaultPort: number,
  ): string {
    const host = this.configService.get<string>(hostEnv, 'localhost');
    const port = this.configService.get<number>(portEnv, defaultPort);
    return `http://${host}:${port}`;
  }

  getServiceUrl(prefix: string): string | null {
    const service = this.services.get(prefix);
    return service ? service.url : null;
  }

  getAllServices(): ServiceConfig[] {
    return Array.from(this.services.values());
  }
}
