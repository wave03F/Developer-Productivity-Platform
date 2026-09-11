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
    const services: ServiceConfig[] = [
      {
        name: 'auth-service',
        url: `http://localhost:${this.configService.get('AUTH_SERVICE_PORT', 3001)}`,
        prefix: 'auth',
      },
      {
        name: 'project-service',
        url: `http://localhost:${this.configService.get('PROJECT_SERVICE_PORT', 3002)}`,
        prefix: 'projects',
      },
      {
        name: 'pipeline-service',
        url: `http://localhost:${this.configService.get('PIPELINE_SERVICE_PORT', 3003)}`,
        prefix: 'pipelines',
      },
      {
        name: 'ai-service',
        url: `http://localhost:${this.configService.get('AI_SERVICE_PORT', 3004)}`,
        prefix: 'ai',
      },
      {
        name: 'notification-service',
        url: `http://localhost:${this.configService.get('NOTIFICATION_SERVICE_PORT', 3005)}`,
        prefix: 'notifications',
      },
    ];

    services.forEach((service) => {
      this.services.set(service.prefix, service);
      this.logger.log(`Registered service: ${service.name} → ${service.url}`);
    });
  }

  getServiceUrl(prefix: string): string | null {
    const service = this.services.get(prefix);
    return service ? service.url : null;
  }

  getAllServices(): ServiceConfig[] {
    return Array.from(this.services.values());
  }
}
