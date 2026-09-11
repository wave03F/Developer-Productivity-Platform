import { DynamicModule, Module, Type } from '@nestjs/common';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';

export interface DatabaseModuleOptions {
  database: string;
  entities: Type<unknown>[];
  synchronize?: boolean;
}

@Module({})
export class DatabaseModule {
  static forRoot(options: DatabaseModuleOptions): DynamicModule {
    return {
      module: DatabaseModule,
      imports: [
        TypeOrmModule.forRootAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService): TypeOrmModuleOptions => ({
            type: 'postgres',
            host: configService.get<string>('POSTGRES_HOST', 'localhost'),
            port: configService.get<number>('POSTGRES_PORT', 5432),
            username: configService.get<string>('POSTGRES_USER', 'devflow'),
            password: configService.get<string>('POSTGRES_PASSWORD', 'devflow_secret'),
            database: options.database,
            entities: options.entities,
            synchronize: options.synchronize ?? configService.get<string>('NODE_ENV') === 'development',
            logging: configService.get<string>('NODE_ENV') === 'development',
            autoLoadEntities: true,
            ssl: configService.get<string>('NODE_ENV') === 'production' ? { rejectUnauthorized: false } : false,
          }),
        }),
      ],
      exports: [TypeOrmModule],
    };
  }
}
