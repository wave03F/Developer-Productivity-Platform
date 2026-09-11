import { DatabaseModule } from './database.module';

describe('DatabaseModule', () => {
  it('forRoot returns a dynamic module bound to DatabaseModule', () => {
    const dynamic = DatabaseModule.forRoot({
      database: 'devflow_test',
      entities: [],
    });

    expect(dynamic.module).toBe(DatabaseModule);
    expect(dynamic.imports).toHaveLength(1);
    // Re-exports TypeOrmModule so consumers can inject repositories.
    expect(dynamic.exports).toBeDefined();
  });

  it('accepts entities and a database name without connecting', () => {
    class SampleEntity {}

    const dynamic = DatabaseModule.forRoot({
      database: 'devflow_sample',
      entities: [SampleEntity],
      synchronize: false,
    });

    // Building the dynamic module must not require a live database.
    expect(dynamic.module).toBe(DatabaseModule);
    expect(Array.isArray(dynamic.imports)).toBe(true);
  });
});
