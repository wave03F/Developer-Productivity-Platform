import { DynamicModule, Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { KafkaProducerService } from './kafka.service';
import { KAFKA_CLIENT } from './kafka.constants';
import { buildKafkaTransportOptions } from './kafka-config';

@Module({})
export class KafkaModule {
  /**
   * Register the Kafka producer client. Connection settings (brokers, TLS,
   * SASL) are derived from environment variables via buildKafkaTransportOptions
   * so local PLAINTEXT and cloud SASL/TLS brokers are both supported.
   */
  static forRoot(): DynamicModule {
    return {
      module: KafkaModule,
      imports: [
        ClientsModule.register([
          {
            name: KAFKA_CLIENT,
            transport: Transport.KAFKA,
            options: buildKafkaTransportOptions(),
          },
        ]),
      ],
      providers: [KafkaProducerService],
      exports: [KafkaProducerService, ClientsModule],
    };
  }
}
