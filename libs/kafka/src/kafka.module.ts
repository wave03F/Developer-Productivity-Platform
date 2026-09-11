import { DynamicModule, Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { KafkaProducerService } from './kafka.service';
import { KAFKA_CLIENT } from './kafka.constants';

export interface KafkaModuleOptions {
  clientId: string;
  groupId: string;
  brokers: string[];
}

@Module({})
export class KafkaModule {
  static register(options: KafkaModuleOptions): DynamicModule {
    return {
      module: KafkaModule,
      imports: [
        ClientsModule.register([
          {
            name: KAFKA_CLIENT,
            transport: Transport.KAFKA,
            options: {
              client: {
                clientId: options.clientId,
                brokers: options.brokers,
              },
              consumer: {
                groupId: options.groupId,
              },
              producer: {
                allowAutoTopicCreation: true,
              },
            },
          },
        ]),
      ],
      providers: [KafkaProducerService],
      exports: [KafkaProducerService, ClientsModule],
    };
  }

  static forRoot(): DynamicModule {
    const brokers = (process.env.KAFKA_BROKERS || 'localhost:9094').split(',');
    const clientId = process.env.KAFKA_CLIENT_ID || 'devflow';
    const groupId = process.env.KAFKA_GROUP_ID || 'devflow-consumer-group';

    return KafkaModule.register({ clientId, groupId, brokers });
  }
}
