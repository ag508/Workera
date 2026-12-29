import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import * as entities from './entities';

/** Everything exported as a class; enums are plain objects. */
export const allEntities = Object.values<unknown>(entities).filter(
  (value): value is new () => object => typeof value === 'function',
);

export function databaseOptions(): DataSourceOptions {
  const { env } = process;
  const production = env.NODE_ENV === 'production';
  return {
    type: 'postgres',
    host: env.DB_HOST || 'localhost',
    port: parseInt(env.DB_PORT || '5432', 10),
    username: env.DB_USERNAME || 'postgres',
    password: env.DB_PASSWORD || 'postgres',
    database: env.DB_NAME || 'workera',
    ssl: env.DB_SSL === 'true',
    // Times set by the database and times set by the app are only comparable in one zone,
    // and the database server may be configured for another.
    extra: { options: `-c timezone=${Intl.DateTimeFormat().resolvedOptions().timeZone}` },
    entities: allEntities,
    // A missing id must fail, not silently match the first row in the table.
    invalidWhereValuesBehavior: { undefined: 'throw' },
    // Development follows the entities directly; production only runs reviewed migrations.
    synchronize: !production,
    migrationsRun: production,
    migrations: [join(__dirname, 'migrations', '*.{js,ts}')],
    logging: env.DB_LOGGING === 'true' ? true : ['error', 'warn'],
  };
}
