import { DynamicModule, Module, Type } from '@nestjs/common';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';

export interface DatabaseModuleOptions {
  database: string;
  entities: Type<unknown>[];
  synchronize?: boolean;
}

/**
 * Resolve whether TypeORM should auto-synchronize the schema.
 *
 * Priority:
 *   1. Explicit `options.synchronize` passed by a service (highest).
 *   2. `DB_SYNCHRONIZE` env var ("true"/"false") — lets ops force it off in prod.
 *   3. Fallback: enabled only in development.
 *
 * Production must never auto-synchronize (risk of destructive schema changes);
 * schema there is applied via migrations run as a separate deployment step.
 */
function resolveSynchronize(
  options: DatabaseModuleOptions,
  configService: ConfigService,
): boolean {
  if (typeof options.synchronize === 'boolean') {
    return options.synchronize;
  }
  const envFlag = configService.get<string>('DB_SYNCHRONIZE');
  if (envFlag === 'true') return true;
  if (envFlag === 'false') return false;
  return configService.get<string>('NODE_ENV') === 'development';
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
          useFactory: (configService: ConfigService): TypeOrmModuleOptions => {
            const nodeEnv = configService.get<string>('NODE_ENV');
            const synchronize = resolveSynchronize(options, configService);

            return {
              type: 'postgres',
              host: configService.get<string>('POSTGRES_HOST', 'localhost'),
              port: configService.get<number>('POSTGRES_PORT', 5432),
              username: configService.get<string>('POSTGRES_USER', 'devflow'),
              password: configService.get<string>(
                'POSTGRES_PASSWORD',
                'devflow_secret',
              ),
              database: options.database,
              entities: options.entities,
              synchronize,
              // Never auto-run migrations on boot — they run as a separate,
              // explicit deployment step to keep schema changes controlled.
              migrationsRun: false,
              logging: nodeEnv === 'development',
              autoLoadEntities: true,
              // Managed cloud Postgres typically requires TLS. Enable it via
              // DB_SSL=true; many providers use self-signed chains, so
              // rejectUnauthorized is relaxed unless DB_SSL_STRICT=true.
              ssl:
                configService.get<string>('DB_SSL') === 'true'
                  ? {
                      rejectUnauthorized:
                        configService.get<string>('DB_SSL_STRICT') === 'true',
                    }
                  : false,
            };
          },
        }),
      ],
      exports: [TypeOrmModule],
    };
  }
}
